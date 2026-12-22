/**
 * The heart of the bridge between the player outside of the page (Claude, through HTTP) and the page of the game
 * (through the WebSocket of the dev server): the commands waiting for the answer of the page, and the events of the
 * page, numbered by the bridge (a reload of the page does not start them again).
 */

export interface BridgeCommand {
    id: number;
    cmd: string;
    args?: unknown;
    player?: number;
}

export interface BridgeAnswer {
    /** HTTP status */
    status: number;
    body: unknown;
}

export type BridgeEvent = Record<string, unknown> & { seq: number };

interface Pending {
    resolve: (answer: BridgeAnswer) => void;
    timer: ReturnType<typeof setTimeout>;
}

/**
 * How long a shot may take to answer (ms): the page answers when the cue strikes, after the tries of the cue, the
 * feathering and the aim shown for as long as the player said (SNKR-76)
 */
const SHOT_TIMEOUT = 30000;

export class ClaudeBridgeCore {
    private nextId = 1;
    private seq = 0;
    private readonly pending = new Map<number, Pending>();
    private readonly events: BridgeEvent[] = [];
    private readonly listeners = new Set<(event: BridgeEvent) => void>();

    /**
     * @param timeout how long the page may take to answer (ms)
     * @param bufferSize how many events are kept for the players who ask for the ones they missed
     */
    constructor(private readonly timeout = 5000, private readonly bufferSize = 500) {
    }

    /**
     * Sends the command to the page and waits for the answer.
     *
     * @param send gives the command to the page; false when no page is open
     */
    request(send: (command: BridgeCommand) => boolean, cmd: string, args?: unknown, player?: number): Promise<BridgeAnswer> {
        const id = this.nextId++;
        return new Promise(resolve => {
            const timer = setTimeout(() => {
                this.pending.delete(id);
                resolve({ status: 504, body: { ok: false, error: 'the page of the game does not answer: open the game in the browser (npm run dev)' } });
            }, cmd === 'shoot' ? Math.max(this.timeout, SHOT_TIMEOUT) : this.timeout);
            this.pending.set(id, { resolve, timer });
            if (!send({ id, cmd, args, player })) {
                clearTimeout(timer);
                this.pending.delete(id);
                resolve({ status: 503, body: { ok: false, error: 'no page of the game is open: open the game in the browser (npm run dev)' } });
            }
        });
    }

    /** The answer of the page to the command */
    reply(id: number, result: unknown): void {
        const pending = this.pending.get(id);
        if (!pending) {
            return;
        }
        clearTimeout(pending.timer);
        this.pending.delete(id);
        pending.resolve({ status: 200, body: result });
    }

    /** An event of the page */
    event(event: Record<string, unknown>): BridgeEvent {
        const numbered: BridgeEvent = { ...event, seq: ++this.seq };
        this.events.push(numbered);
        if (this.events.length > this.bufferSize) {
            this.events.shift();
        }
        this.listeners.forEach(listener => listener(numbered));
        return numbered;
    }

    eventsSince(seq: number): BridgeEvent[] {
        return this.events.filter(event => event.seq > seq);
    }

    /** The number of the last event (0: none yet) */
    lastSeq(): number {
        return this.seq;
    }

    /**
     * The events after seq; when there are none yet, waits for the next one (at most wait ms, then an empty list).
     */
    waitForEvents(seq: number, wait: number): Promise<BridgeEvent[]> {
        const ready = this.eventsSince(seq);
        if (ready.length || wait <= 0) {
            return Promise.resolve(ready);
        }
        return new Promise(resolve => {
            const done = (): void => {
                clearTimeout(timer);
                this.listeners.delete(listener);
                resolve(this.eventsSince(seq));
            };
            const listener = (): void => done();
            const timer = setTimeout(done, wait);
            this.listeners.add(listener);
        });
    }

    /** Every new event; returns the function that stops it */
    subscribe(listener: (event: BridgeEvent) => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }
}
