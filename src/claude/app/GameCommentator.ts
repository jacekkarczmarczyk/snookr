import { overLine, shotLine, tableLine } from '../../../scripts/claudeCommentary.mjs';
import type { DescribedTable } from '../../../scripts/claudeCommentary.mjs';
import { silenceWatch } from '../../../scripts/claudeWatch.mjs';
import { withoutTags } from '../commentaryDrawing';
import type { CommentatorStatus } from '../commentatorVoice';
import type { ApiCall, ApiEventWithSeq, ApiState } from '../types';
import type { GameCall } from './GamePlayer';
import type { ClaudeHost, ClaudeSession } from './host';

export interface CommentatorSetup {
    game: GameCall;
    host: ClaudeHost;
    model: string;
    effort?: string;
    instructions: string;
    onTrouble(trouble: string): void;
}

/** How often it is looked whether nobody speaks (ms) */
const SILENCE_STEP = 1000;
/** So many of its sentences the session of the next frame is told */
const WORDS_KEPT = 20;
/** What the commentator answers when it wants to say nothing */
const SILENT = /^[\s"'„”.…-]*$/;

/**
 * The commentator of the match (SNKR-182): a session of its own that gets a line a shot and answers with the words to
 * say, nothing else: no tools, no table to ask for. It sees what anybody watching does, never the plan of a player.
 */
export class GameCommentator {
    private session: Promise<ClaudeSession> | null = null;
    private busy = false;
    private stopped = false;
    /** The match is over: the words of goodbye are the last ones */
    private leaving = false;
    /** The lines that came while it was answering */
    private lines: string[] = [];
    /** What became of its last words, told with the next line */
    private remark = '';
    /** How the frames ended, and its words, for the session of the next frame */
    private readonly frames: string[] = [];
    private readonly words: string[] = [];
    /** The end of a frame waits to be told; it has been told: once answered, a new session goes on */
    private frameOver = false;
    private lastOfFrame = false;
    /** The call of the shot being played, and where the balls were before it */
    private called: ApiCall | null = null;
    private places: Record<string, string> = {};
    private readonly silence = silenceWatch(Date.now());
    private readonly timer: ReturnType<typeof setInterval>;
    /** The events one after another: each reads the state of the game */
    private queue: Promise<void> = Promise.resolve();

    constructor(private readonly setup: CommentatorSetup) {
        this.timer = setInterval(() => {
            if (!this.busy && !this.leaving && this.silence.isDue(Date.now())) {
                this.enqueue(() => this.tellTable('quiet: say something'));
            }
        }, SILENCE_STEP);
        this.enqueue(() => this.tellTable('now: the match begins, greet the audience in one sentence'));
    }

    /** Every event of the game */
    tell(event: ApiEventWithSeq): void {
        this.enqueue(() => this.read(event));
    }

    stop(): void {
        this.stopped = true;
        clearInterval(this.timer);
        void this.session?.then(session => session.stop(), () => undefined);
        this.session = null;
    }

    private enqueue(step: () => Promise<void>): void {
        this.queue = this.queue.then(() => this.stopped ? undefined : step()).catch((error: unknown) => console.warn('Snookr commentator:', error));
    }

    private async read(event: ApiEventWithSeq): Promise<void> {
        switch (event.type) {
            case 'said':
                if (event.message.kind === 'commentary') {
                    this.silence.said(event.message.text, Date.now());
                }
                break;
            case 'shotStarted':
                this.called = (await this.state())?.turn.call ?? null;
                break;
            case 'shotCompleted': {
                const [state, table] = [await this.state(), await this.describe()];
                if (state) {
                    this.say(shotLine(event, state, table, this.called, this.places));
                    this.places = table.places;
                }
                this.called = null;
                break;
            }
            case 'frameOver': {
                const line = overLine(event, (await this.state())?.players);
                this.frames.push(line);
                this.frameOver = true;
                this.say(line);
                break;
            }
            case 'matchOver':
                this.leaving = true;
                this.say(`${overLine(event, (await this.state())?.players)} | say goodbye`);
                break;
        }
    }

    private async tellTable(word: string): Promise<void> {
        const [state, table] = [await this.state(), await this.describe()];
        // not while the balls roll (the line of the shot comes), while Claude is held back or without a match
        if (state?.balls.length && ['aiming', 'inHand', 'question'].includes(state.turn.phase)) {
            this.places = table.places;
            this.say(tableLine(word, state, table));
        }
    }

    /** Gives the line to the commentator; those that come while it answers go together after the answer */
    private say(line: string): void {
        this.silence.told(Date.now());
        this.lines.push(line);
        void this.send();
    }

    private async send(): Promise<void> {
        if (this.busy || this.stopped || !this.lines.length) {
            return;
        }
        this.busy = true;
        const message = [this.session ? '' : this.recap(), this.remark, ...this.lines.splice(0)].filter(Boolean).join('\n');
        this.remark = '';
        this.lastOfFrame = this.frameOver;
        this.frameOver = false;
        try {
            const { host, model, effort, instructions } = this.setup;
            this.session ??= host.start({
                model,
                effort,
                instructions,
                tools: [],
                onTool: () => Promise.resolve({ text: 'there are no tools', failed: true }),
                onAnswer: ({ text, error }) => error ? this.trouble(error) : void this.speak(text),
                onExit: complaint => this.trouble(complaint),
            });
            (await this.session).send(message);
        } catch (error) {
            this.trouble(error instanceof Error ? error.message : String(error));
        }
    }

    private async speak(words: string): Promise<void> {
        const text = words.trim();
        if (!this.stopped && !SILENT.test(text)) {
            const said = await this.setup.game<{ notes?: string[]; voice: CommentatorStatus }>('say', { kind: 'commentary', text });
            this.remark = said.ok ? remarkOf(said.notes, said.voice) : `[not said: ${said.error}]`;
            this.words.push(text);
        }
        if (this.lastOfFrame && !this.leaving) {
            // every line costs all that was said in the session before: the next frame has a new one (SNKR-194)
            void this.session?.then(session => session.stop(), () => undefined);
            this.session = null;
        }
        this.busy = false;
        if (this.leaving && !this.lines.length) {
            this.stop();
        } else {
            void this.send();
        }
    }

    /** What a session that comes after another one has to know; empty: it is the first one */
    private recap(): string {
        return this.frames.length ? [
            '[The match goes on and you have been commentating it from its beginning: no greeting. The frames so far:',
            ...this.frames,
            'Your last words, not to be repeated (neither the jokes nor the comparisons):',
            ...this.words.slice(-WORDS_KEPT).map(words => `- ${withoutTags(words)}`),
            ']',
        ].join('\n') : '';
    }

    private trouble(text: string): void {
        if (!this.stopped) {
            this.stop();
            this.setup.onTrouble(text);
        }
    }

    private async state(): Promise<ApiState | null> {
        const answer = await this.setup.game<{ state: ApiState }>('getState');
        return answer.ok ? answer.state : null;
    }

    private async describe(): Promise<DescribedTable> {
        const answer = await this.setup.game<DescribedTable>('describe');
        return answer.ok ? answer : { balls: '', options: [], places: {} };
    }
}

/** What the commentator should know of its last words: not drawn, or late */
function remarkOf(notes: readonly string[] | undefined, voice: CommentatorStatus): string {
    const parts = [
        ...(notes?.length ? [`not drawn: ${notes.join('; ')}`] : []),
        ...(voice.speaking && voice.speaking.left > 4 ? [`your words before were still being said for ${Math.round(voice.speaking.left)} s: speak shorter`] : []),
        ...(voice.waiting ? ['words of yours were replaced and nobody heard them'] : []),
    ];
    return parts.length ? `[${parts.join(' | ')}]` : '';
}
