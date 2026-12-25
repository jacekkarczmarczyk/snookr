import { overLine, shotLine, tableLine } from '../../scripts/claudeCommentary.mjs';
import type { DescribedTable } from '../../scripts/claudeCommentary.mjs';
import { silenceWatch } from '../../scripts/claudeWatch.mjs';
import { withoutTags } from './commentaryDrawing';
import type { CommentatorStatus } from './commentatorVoice';
import { matchInstructions } from './rulesOfGames';
import type { ApiCall, ApiEventWithSeq, ApiState, GameCall } from '../api/types';
import type { ClaudeHost, ClaudeSession } from '../desktop/host';

export interface CommentatorSetup {
    game: GameCall;
    host: ClaudeHost;
    model: string;
    effort?: string;
    /** As they are now: when others commentate from now on, a new session goes on with them (SNKR-173) */
    instructions(): string;
    /** Whether it is turned on when the match begins, see turn */
    on: boolean;
    /** Whether it saves tokens now: quiet when nothing happens (SNKR-125) */
    isSaving(): boolean;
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
    /** What the session was told when it began */
    private told = '';
    private busy = false;
    private stopped = false;
    private on: boolean;
    /** It comes into a match that is on already */
    private late = false;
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
    /** The rules of the game and how the match is set up: every session is told them (SNKR-213) */
    private match: DescribedTable['match'];
    private readonly silence = silenceWatch(Date.now(), undefined, () => this.setup.isSaving());
    private readonly timer: ReturnType<typeof setInterval>;
    /** The events one after another: each reads the state of the game */
    private queue: Promise<void> = Promise.resolve();

    constructor(private readonly setup: CommentatorSetup) {
        this.on = setup.on;
        this.timer = setInterval(() => {
            if (this.on && !this.busy && !this.leaving && this.silence.isDue(Date.now())) {
                this.enqueue(() => this.tellTable('quiet: say something', true));
            }
        }, SILENCE_STEP);
        if (this.on) {
            this.enqueue(() => this.tellTable('now: the match begins, greet the audience in one sentence'));
        }
    }

    /** Turned off it has no session, so it costs nothing; turned on again a new one is told how the match has gone (SNKR-211) */
    turn(on: boolean): void {
        if (on === this.on || this.stopped) {
            return;
        }
        this.on = on;
        if (on) {
            this.late = true;
            this.enqueue(() => this.tellTable('now: say in one sentence what is going on'));
            return;
        }
        this.endSession();
        this.busy = false;
        this.lines = [];
        this.remark = '';
        this.frameOver = false;
        this.lastOfFrame = false;
        this.called = null;
        this.places = {};
        if (this.leaving) {
            this.stop();
        }
    }

    /** Every event of the game */
    tell(event: ApiEventWithSeq): void {
        this.enqueue(() => this.read(event));
    }

    stop(): void {
        this.stopped = true;
        clearInterval(this.timer);
        this.endSession();
    }

    private endSession(): void {
        void this.session?.then(session => session.stop(), () => undefined);
        this.session = null;
    }

    private enqueue(step: () => Promise<void>): void {
        this.queue = this.queue.then(() => this.stopped ? undefined : step()).catch((error: unknown) => console.warn('Snookr commentator:', error));
    }

    private async read(event: ApiEventWithSeq): Promise<void> {
        if (!this.on) {
            // only what the session after it is turned on has to know
            if (event.type === 'frameOver') {
                this.frames.push(overLine(event, (await this.state())?.players));
            } else if (event.type === 'matchOver') {
                this.stop();
            }
            return;
        }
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

    private async tellTable(word: string, quiet = false): Promise<void> {
        const [state, table] = [await this.state(), await this.describe()];
        // not while the balls roll (the line of the shot comes), while Claude is held back or without a match
        if (state?.balls.length && ['aiming', 'inHand', 'question'].includes(state.turn.phase)) {
            this.places = table.places;
            this.say(tableLine(word, state, table), quiet);
        }
    }

    /** Gives the line to the commentator; those that come while it answers go together after the answer */
    private say(line: string, quiet = false): void {
        if (!this.on) {
            return;
        }
        this.silence.told(Date.now(), quiet);
        this.lines.push(line);
        void this.send();
    }

    private async send(): Promise<void> {
        if (this.busy || this.stopped || !this.lines.length) {
            return;
        }
        this.busy = true;
        const instructions = this.setup.instructions();
        if (this.session && instructions !== this.told) {
            this.endSession();
            this.late = true;
        }
        this.told = instructions;
        const message = [this.session ? '' : this.recap(), this.remark, ...this.lines.splice(0)].filter(Boolean).join('\n');
        this.remark = '';
        this.lastOfFrame = this.frameOver;
        this.frameOver = false;
        const { host, model, effort } = this.setup;
        const session: Promise<ClaudeSession> = this.session ?? host.start({
            model,
            effort,
            shortCache: true,
            instructions: this.match ? `${instructions}\n\n${matchInstructions(this.match)}` : instructions,
            tools: [],
            onTool: () => Promise.resolve({ text: 'there are no tools', failed: true }),
            onAnswer: ({ text, error }) => {
                if (error) {
                    this.trouble(error, session);
                } else if (this.session === session) {
                    void this.speak(text, session);
                }
            },
            onExit: complaint => this.trouble(complaint, session),
        });
        this.session = session;
        try {
            const started = await session;
            if (this.session === session) {
                started.send(message);
            }
        } catch (error) {
            this.trouble(error instanceof Error ? error.message : String(error), session);
        }
    }

    private async speak(words: string, session: Promise<ClaudeSession>): Promise<void> {
        const text = words.trim();
        if (!this.stopped && !SILENT.test(text)) {
            const said = await this.setup.game<{ notes?: string[]; voice: CommentatorStatus }>('say', { kind: 'commentary', text });
            this.words.push(text);
            if (this.session !== session) {
                // turned off while it spoke
                return;
            }
            this.remark = said.ok ? remarkOf(said.notes, said.voice) : `[not said: ${said.error}]`;
        }
        if (this.lastOfFrame && !this.leaving) {
            // every line costs all that was said in the session before: the next frame has a new one (SNKR-194)
            this.endSession();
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
        return this.frames.length || this.late ? [
            '[The match goes on and you have been commentating it from its beginning: no greeting. The frames so far:',
            ...(this.frames.length ? this.frames : ['none, this is the first one']),
            ...(this.words.length ? ['Your last words, not to be repeated (neither the jokes nor the comparisons):'] : []),
            ...this.words.slice(-WORDS_KEPT).map(words => `- ${withoutTags(words)}`),
            ']',
        ].join('\n') : '';
    }

    /** Not of a session given up in the meantime */
    private trouble(text: string, session: Promise<ClaudeSession>): void {
        if (!this.stopped && this.session === session) {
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
        if (!answer.ok) {
            return { balls: '', options: [], places: {} };
        }
        this.match = answer.match;
        return answer;
    }
}

/** What the commentator should know of its last words: not drawn, or late */
function remarkOf(notes: readonly string[] | undefined, voice: CommentatorStatus): string {
    const parts = [
        ...(notes?.length ? [`not drawn or not said: ${notes.join('; ')}`] : []),
        ...(voice.speaking && voice.speaking.left > 4 ? [`your words before were still being said for ${Math.round(voice.speaking.left)} s: speak shorter`] : []),
        ...(voice.waiting ? ['words of yours were replaced and nobody heard them'] : []),
    ];
    return parts.length ? `[${parts.join(' | ')}]` : '';
}
