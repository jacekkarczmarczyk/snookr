/**
 * The heart of the bridge between Claude outside of the page (through HTTP) and the page of the app (through the
 * WebSocket of the dev server): the commands waiting for the answer of the page, and the events of the page,
 * numbered by the bridge (a reload of the page does not start them again). It knows no app (SNKR-63).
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

export interface BridgeCoreOptions {
    /** The commands the page may take longer to answer, and how long (ms); the others get the timeout */
    slowCommands?: Readonly<Record<string, number>>;
    /** What the page is, in the errors: "no page of {page} is open: open {page} in the browser" */
    page?: string;
    /**
     * How long a client counts as connected after its last request ended (ms): a client that waits for the events
     * in a loop (wait-turn) is between two requests for a moment (SNKR-102)
     */
    clientGrace?: number;
}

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
    private readonly slowCommands: Readonly<Record<string, number>>;
    private readonly page: string;
    private readonly clientGrace: number;
    /** The open requests of each client that waits for the events (SNKR-102) */
    private readonly clients = new Map<string, number>();
    private readonly clientListeners = new Set<(clients: string[]) => void>();

    constructor(private readonly timeout = 5000, private readonly bufferSize = 500, { slowCommands = {}, page = 'the app', clientGrace = 10000 }: BridgeCoreOptions = {}) {
        this.slowCommands = slowCommands;
        this.page = page;
        this.clientGrace = clientGrace;
    }

    /**
     * A client (e.g. a player of the app) waits for the events: it counts as connected until the function returned is
     * called and the grace time after it is over (SNKR-102).
     */
    connect(client: string): () => void {
        const count = this.clients.get(client) ?? 0;
        this.clients.set(client, count + 1);
        if (count === 0) {
            this.tellClients();
        }
        let released = false;
        return () => {
            if (released) {
                return;
            }
            released = true;
            setTimeout(() => {
                const left = (this.clients.get(client) ?? 1) - 1;
                if (left > 0) {
                    this.clients.set(client, left);
                    return;
                }
                this.clients.delete(client);
                this.tellClients();
            }, this.clientGrace);
        };
    }

    /** The clients connected now, sorted */
    connectedClients(): string[] {
        return [...this.clients.keys()].sort();
    }

    /** Told the clients connected after every change; returns the function that stops it */
    onClients(listener: (clients: string[]) => void): () => void {
        this.clientListeners.add(listener);
        return () => this.clientListeners.delete(listener);
    }

    private tellClients(): void {
        const clients = this.connectedClients();
        this.clientListeners.forEach(listener => listener(clients));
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
                resolve({ status: 504, body: { ok: false, error: `the page of ${this.page} does not answer: open ${this.page} in the browser (npm run dev)` } });
            }, Object.hasOwn(this.slowCommands, cmd) ? Math.max(this.timeout, this.slowCommands[cmd]) : this.timeout);
            this.pending.set(id, { resolve, timer });
            if (!send({ id, cmd, args, player })) {
                clearTimeout(timer);
                this.pending.delete(id);
                resolve({ status: 503, body: { ok: false, error: `no page of ${this.page} is open: open ${this.page} in the browser (npm run dev)` } });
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
