import type { ClaudeHost, ClaudeSession, GameTool, ToolAnswer } from '../../desktop/host';
import { getLocale } from '../../texts/i18n';
import type { AskedClaude } from '../AskedShots';
import type { AskedOfClaude, FoundForClaude, SearchAsked, TrainingApi } from '../TrainingApi';

/** Asked for so many shots the session is changed for a new one: every message costs all that was said before */
const MAX_REQUESTS = 6;
/** So many uses of the tools for one shot, then it has to answer */
const MAX_TOOLS = 25;
/** The shots found before Claude is asked: so many are told */
const TOLD = 5;

type Args = Record<string, unknown>;

const failed = (text: string): ToolAnswer => ({ text, failed: true });
const number = (description: string, range: { minimum?: number; maximum?: number } = {}) => ({ type: 'number', description, ...range });
const ball = (description: string) => ({ type: 'string', description });
const POINT = { type: 'object', properties: { x: number('up on the screen'), y: number('to the right') }, required: ['x', 'y'] };
const SPIN = { type: 'object', properties: { forward: number('top +, back -', { minimum: -1, maximum: 1 }), side: number('right +, left -', { minimum: -1, maximum: 1 }) }, required: ['forward', 'side'] };
const SHOT = { aim: { ...POINT, description: 'the point the cue ball is sent to' }, power: number('1 to 100', { minimum: 1, maximum: 100 }), spin: SPIN };

const TOOLS: readonly GameTool[] = [
    {
        name: 'search',
        description: 'Tries thousands of shots and gives the best that pot a ball and meet every condition given (left out: any). About two seconds.',
        inputSchema: {
            type: 'object',
            properties: {
                ball: ball('the ball to be potted'),
                pocket: { type: 'string', enum: ['lt', 'mt', 'rt', 'lb', 'mb', 'rb'] },
                through: { type: 'array', items: { type: 'string' }, description: 'balls hit before the pot, by any ball (combination, kiss, carom)' },
                first: ball('the ball the cue ball hits first'),
                kick: number('exactly so many cushions of the cue ball before it hits a ball (0: straight, 2: a double kick); left out: straight if it can be'),
                kiss: ball('the ball that the potted one hits after a cushion and before it goes in (a rail kiss)'),
                bank: number('exactly so many cushions of the potted ball before it goes in (0: clean)'),
                also: { type: 'array', items: { type: 'string' }, description: 'balls that go in too' },
                alone: { type: 'boolean', description: 'no other ball goes in' },
                apart: { type: 'array', items: { type: 'object', properties: { ball: ball('one'), from: ball('the other'), distance: number('at least, after the shot') }, required: ['ball', 'from', 'distance'] } },
                near: { type: 'array', description: 'where a ball stops (white: the cue ball)', items: { type: 'object', properties: { ball: ball('the ball'), x: number('up'), y: number('right'), within: number('the radius of the circle') }, required: ['ball', 'x', 'y', 'within'] } },
                minPower: SHOT.power, maxPower: SHOT.power, spin: SPIN,
            },
        },
    },
    {
        name: 'simulate',
        description: 'Tells exactly what each of the shots would do.',
        inputSchema: { type: 'object', properties: { shots: { type: 'array', items: { type: 'object', properties: SHOT, required: ['aim', 'power'] }, minItems: 1, maxItems: 40 } }, required: ['shots'] },
    },
    {
        name: 'play',
        description: 'Plays the shot on the table, once: the number of a found one, or your own. It does the same as in the search or the simulation.',
        inputSchema: { type: 'object', properties: { found: number('its number'), ...SHOT } },
    },
];

function instructions(): string {
    return `You are the partner of a player who trains snooker and pool on a table without rules, turns or score. The player asks you for a shot; you find it with the tools and play it. There is no error of a hand: the shot does exactly what the search or the simulation told.

- A message gives the table, what the player pointed at, and what they wrote. Do exactly that. What they left out is yours to choose: the simple and sensible shot of a professional.
- Turn the words into the conditions of search: "double kick" is kick 2, "move the 15 away from the black" is apart with a distance clearly larger than now. Check the events and the balls after the shot before you play it.
- Nothing found: loosen what the player did not ask for (power, spin, the pocket), not what they did. If it still cannot be done, do not play anything else.
- Then play, once. Decide quickly, the player waits: a few uses of the tools at most.
- End with one or two short sentences to the player, in ${getLocale() === 'pl' ? 'Polish' : 'English'}, plain text without markdown: what you played and why, or why it cannot be done and what could. They are shown over the table. Name the balls by number or colour, the pockets and the cushions as seen on the screen, never by coordinates or codes.

GEOMETRY
- x grows up on the screen, y to the right; the table lies with its long side across the screen. The cushions: x1 top, x0 bottom (the long ones), y0 left, y1 right.
- The pockets: lt mt rt lb mb rb (left, middle, right; top, bottom).
- The events of a shot in their order: hit (which balls), cushion (the ball and the side), jaw, pot.`;
}

const round = ({ x, y }: { x: number; y: number }): string => `${x.toFixed(1)},${y.toFixed(1)}`;

function pointed({ ball: potted, pocket, through, note }: AskedOfClaude): string {
    return [
        `pot: ${potted ?? 'not said'}`,
        `pocket: ${pocket ? pocket.along[0] + pocket.across[0] : 'not said'}`,
        ...(through.length ? [`over the balls: ${through.join(', ')}`] : []),
        note ? `The player wrote: ${JSON.stringify(note)}` : 'The player wrote nothing: choose the shot.',
    ].join('\n');
}

/** One request of the user, till the answer */
interface Request {
    asked: AskedOfClaude;
    signal: AbortSignal;
    found: FoundForClaude[];
    tools: number;
    played: boolean;
    resolve(answer: { text: string; played: boolean }): void;
    reject(error: Error): void;
}

/**
 * Claude at the training when no session waits outside of the game (SNKR-237): run by the desktop app as in a match. It
 * gets the table and what is asked for, searches with the code of the game, plays and says a word.
 */
export class TrainingClaude implements AskedClaude {
    private session: Promise<ClaudeSession> | null = null;
    private requests = 0;
    private request: Request | null = null;

    constructor(private readonly host: ClaudeHost, private readonly api: Pick<TrainingApi, 'getState' | 'search' | 'simulate' | 'shoot'>, private readonly model: () => string) {}

    async play(asked: AskedOfClaude, signal: AbortSignal): Promise<{ text: string; played: boolean }> {
        if (this.request || this.requests >= MAX_REQUESTS) {
            this.stop();
        }
        this.requests++;
        const answer = new Promise<{ text: string; played: boolean }>((resolve, reject) => {
            this.request = { asked, signal, found: [], tools: 0, played: false, resolve, reject };
        });
        const { request } = this;
        signal.addEventListener('abort', () => {
            // the shot itself ends the asking too
            if (this.request === request && !request!.played) {
                this.stop();
            }
        }, { once: true });
        this.send(request!).catch((error: unknown) => this.fail(error instanceof Error ? error : new Error(String(error))));
        return answer;
    }

    stop(): void {
        const { session, request } = this;
        this.session = null;
        this.request = null;
        this.requests = 0;
        request?.resolve({ text: '', played: request.played });
        void session?.then(running => running.stop(), () => undefined);
    }

    private fail(error: Error): void {
        const { request } = this;
        this.request = null;
        this.stop();
        request?.reject(error);
    }

    /** The session starts while the first shots are searched */
    private async send(request: Request): Promise<void> {
        const { asked } = request;
        const starting = this.start();
        // its failure is told when it is awaited below
        starting.catch(() => undefined);
        const state = this.api.getState();
        const first = await this.search(request, { ball: asked.ball ?? undefined, pocket: asked.pocket ? asked.pocket.along[0] + asked.pocket.across[0] : undefined, through: asked.through }, TOLD);
        const session = await starting;
        if (this.request === request) {
            session.send(`THE TABLE\n${JSON.stringify(state)}\n\nASKED FOR\n${pointed(asked)}\n\nFOUND ALREADY${asked.note ? ' (without what the player wrote)' : ''}\n${first.text}`);
        }
    }

    private start(): Promise<ClaudeSession> {
        return this.session ??= this.host.start({
            model: this.model(),
            instructions: instructions(),
            tools: TOOLS,
            onTool: (name, args) => this.runTool(name, args),
            onAnswer: ({ text, error }) => {
                const { request } = this;
                if (error) {
                    this.fail(new Error(error));
                } else if (request) {
                    this.request = null;
                    request.resolve({ text: text.trim(), played: request.played });
                }
            },
            onExit: complaint => this.fail(new Error(complaint)),
        });
    }

    private async runTool(name: string, args: Args): Promise<ToolAnswer> {
        const { request } = this;
        if (!request || request.signal.aborted && !request.played) {
            return failed('the player has given it up: end your answer');
        }
        if (request.played) {
            return failed('the shot has been played: end your answer');
        }
        if (++request.tools > MAX_TOOLS) {
            return failed('too long: end your answer');
        }
        switch (name) {
            case 'search':
                return this.search(request, args as SearchAsked);
            case 'simulate':
                return this.simulate(args);
            case 'play':
                return this.shoot(request, args);
            default:
                return failed(`no tool ${name}`);
        }
    }

    private async search(request: Request, asked: SearchAsked, count?: number): Promise<ToolAnswer> {
        const answer = await this.api.search(asked, request.signal);
        if (!answer.ok) {
            return failed(answer.error);
        }
        const from = request.found.length;
        const shots = answer.shots.slice(0, count);
        request.found.push(...shots);
        return { text: shots.length ? shots.map((shot, index) => describe(from + index + 1, shot)).join('\n') : 'No shot does it.' };
    }

    private simulate(args: Args): ToolAnswer {
        const shots = (Array.isArray(args.shots) ? args.shots as Args[] : []).map(shotOf);
        const answer = this.api.simulate(shots);
        return answer.ok ? { text: answer.results.map((result, index) => `${index + 1}: ${outcome(result)}`).join('\n') } : failed(answer.error);
    }

    private async shoot(request: Request, args: Args): Promise<ToolAnswer> {
        const shot = args.found === undefined ? shotOf(args) : request.found[Number(args.found) - 1];
        if (!shot) {
            return failed('there is no found shot of this number');
        }
        // from now on the end of the asking is the shot itself
        request.played = true;
        const answer = await this.api.shoot(shot);
        if (!answer.ok) {
            request.played = false;
            return failed(answer.error);
        }
        return { text: `Played: ${outcome(answer)}. Now end with your words for the player.` };
    }
}

function shotOf(args: Args): Parameters<TrainingApi['shoot']>[0] {
    // checked by the API
    const { aim, power, spin } = args as unknown as { aim: { x: number; y: number }; power: number; spin?: { forward: number; side: number } };
    return { aimAt: aim, power, spin: spin ?? { forward: 0, side: 0 } };
}

function outcome({ events, balls }: Pick<FoundForClaude, 'events' | 'balls'>): string {
    const course = events.map(event => event.type === 'hit' ? `hit ${event.balls.join('-')}` : event.type === 'cushion' ? `${event.ball} cushion ${event.side}` : `${event.ball} ${event.type} ${event.pocket}`);
    return `${course.join(', ') || 'nothing hit'}; after it ${balls.map(({ ball: name, ...at }) => `${name} ${round(at)}`).join(', ')}`;
}

function describe(index: number, shot: FoundForClaude): string {
    return `found ${index}: power ${Math.round(shot.power)}, spin ${shot.spin.forward}/${shot.spin.side}, forgives ${Math.round(shot.ease * 100)} % of small errors; ${outcome(shot)}`;
}
