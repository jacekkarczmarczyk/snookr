import type { OfferedPot, Offers } from '../../../scripts/claudeOffers.mjs';
import { planStep } from '../../../scripts/claudeRoutes.mjs';
import { isSettled, isTurnOf } from '../../../scripts/claudeWatch.mjs';
import type { SimulatedShot, SimulationResult, BlockedShot } from '../../shots/simulateShot';
import type { ApiEventWithSeq, ApiPlanStep, ApiResult, ApiShot, ApiState, GameCall, XY } from '../../api/types';
import type { FindOffers } from './findOffers';
import type { ClaudeHost, ClaudeSession, ToolAnswer } from '../../desktop/host';
import { playerInstructions } from './playerInstructions';
import { playerTools } from './playerTools';
import { describeShot, describeTurn, nameOf, optionsOf } from './turnText';
import type { ShotCompleted } from './turnText';

export interface PlayerSetup {
    player: number;
    game: GameCall;
    host: ClaudeHost;
    findOffers: FindOffers;
    model: string;
    effort?: string;
    /** Claude cannot play: the words for the players (null: it plays again) */
    onTrouble(trouble: string | null): void;
}

/** How long the cue shows the aim before a shot (ms): shorter for an option played as it stands */
const SHOW_OPTION = 400;
const SHOW_OWN = 900;
/** How long a shot may take till the balls stop and somebody is to play (ms) */
const SHOT_TIME = 90000;
/** How long the game takes to go on from the answer to a question (ms) */
const NEXT_TURN_TIME = 300;
/** So many times the player is reminded of its turn before the game plays the best option for it */
const MAX_REMINDERS = 2;

type Args = Record<string, unknown>;

const failed = (text: string): ToolAnswer => ({ text, failed: true });
const numberOf = (value: unknown): number | undefined => value === undefined || value === null || value === '' || !Number.isFinite(Number(value)) ? undefined : Number(value);

function pointOf(value: unknown): XY | undefined {
    const [x, y] = [numberOf((value as XY | undefined)?.x), numberOf((value as XY | undefined)?.y)];
    return x === undefined || y === undefined ? undefined : { x, y };
}

function spinOf(value: unknown): { forward: number; side: number } {
    const { forward, side } = (value ?? {}) as Args;
    return { forward: numberOf(forward) ?? 0, side: numberOf(side) ?? 0 };
}

/** No safety can be called, though the shot must be (10-ball, bank pool): the ball into the nearest pocket, off any rail */
function anyPocket({ balls, table }: ApiState, id: number): { pocket?: number; rails?: number[] } {
    const ball = balls.find(each => each.id === id);
    if (!ball || !table) {
        return {};
    }
    const distance = ({ x, y }: XY): number => Math.hypot(x - ball.x, y - ball.y);
    const [nearest] = [...table.pockets].sort((one, other) => distance(one) - distance(other));
    return { pocket: nearest.id, ...(table.rails ? { rails: [Number(Object.keys(table.rails)[0])] } : {}) };
}

/**
 * A player of Claude in the match (SNKR-182): a session of its own, told when it is its turn with all it needs, playing
 * by the tools. The game goes on whatever the session does: one that ends its answer without a shot is reminded, and at
 * last the best option is played for it.
 */
export class GamePlayer {
    private session: Promise<ClaudeSession> | null = null;
    /** A message is being answered */
    private busy = false;
    private stopped = false;
    private reminders = 0;
    /** What was told of the turn now, for the options by their numbers */
    private offers: Offers | null = null;
    private level: { planDepth: number | null; simulations: number | null } = { planDepth: null, simulations: null };
    private lastShot: ShotCompleted | null = null;
    /** The events since the shot being played (null: none is) */
    private shot: { events: ApiEventWithSeq[]; settled: () => void } | null = null;

    constructor(private readonly setup: PlayerSetup) {}

    /** Every event of the game */
    tell(event: ApiEventWithSeq): void {
        const { player } = this.setup;
        if (this.stopped) {
            return;
        }
        if (event.type === 'shotCompleted') {
            this.lastShot = event;
        }
        if (event.type === 'turn' && event.player === player) {
            this.level = { planDepth: event.planDepth, simulations: event.simulations };
        }
        if (event.type === 'frameOver') {
            this.forget();
        }
        if (this.shot) {
            this.shot.events.push(event);
            if (event.type === 'frameOver' || isSettled(this.shot.events)) {
                this.shot.settled();
            }
            return;
        }
        if (event.type === 'turn' && event.player === player || event.type === 'question' && event.question.decider === player) {
            void this.wake();
        }
    }

    stop(): void {
        this.stopped = true;
        this.shot?.settled();
        void this.session?.then(session => session.stop(), () => undefined);
        this.session = null;
    }

    /**
     * The frame is over: the next one is played by a new session (SNKR-194). Every message costs all that was said in
     * the session before, and the turn tells all there is to know of the table.
     */
    private forget(): void {
        const { session } = this;
        this.session = null;
        this.busy = false;
        this.reminders = 0;
        this.lastShot = null;
        void session?.then(running => running.stop(), () => undefined);
    }

    /** Tells the player its turn, unless it is answering already: then the end of the answer sees to it */
    private async wake(): Promise<void> {
        if (this.busy || this.stopped) {
            return;
        }
        this.busy = true;
        try {
            const state = await this.state();
            const text = state && await this.turnText(state);
            if (!text || this.stopped) {
                this.busy = false;
                return;
            }
            (await this.start(state)).send(text);
        } catch (error) {
            this.trouble(error instanceof Error ? error.message : String(error));
        }
    }

    private start(state: ApiState): Promise<ClaudeSession> {
        const { player, host, model, effort } = this.setup;
        this.session ??= host.start({
            model,
            effort,
            instructions: playerInstructions(state, player),
            tools: playerTools(state, this.level.simulations),
            onTool: (name, args) => this.runTool(name, args),
            onAnswer: ({ text, error }) => error ? this.trouble(error) : void this.answered(text),
            onExit: complaint => this.trouble(complaint),
        });
        return this.session;
    }

    private trouble(text: string): void {
        if (this.stopped) {
            return;
        }
        const { session } = this;
        this.session = null;
        this.busy = false;
        void session?.then(running => running.stop(), () => undefined);
        this.setup.onTrouble(text);
    }

    /** Tries once more after a trouble */
    retry(): void {
        this.reminders = 0;
        this.setup.onTrouble(null);
        void this.wake();
    }

    /** The answer is over; the turn may still wait for a shot */
    private async answered(text: string): Promise<void> {
        this.busy = false;
        const state = await this.state();
        if (this.stopped || this.busy || !state || !isTurnOf(state, this.setup.player)) {
            return;
        }
        if (++this.reminders > MAX_REMINDERS) {
            console.warn(`Snookr: the player ${this.setup.player} does not play (${text.slice(0, 200)}), the best option is played for it`);
            this.busy = true;
            await this.playForIt(state);
            this.busy = false;
            void this.wakeIfTurn();
            return;
        }
        void this.wake();
    }

    private async wakeIfTurn(): Promise<void> {
        const state = await this.state();
        if (state && isTurnOf(state, this.setup.player)) {
            void this.wake();
        }
    }

    private async playForIt(state: ApiState): Promise<void> {
        if (state.turn.phase === 'question') {
            await this.runTool('choose', { index: 0 });
            return;
        }
        await this.turnText(state);
        const options = optionsOf(this.offers);
        const best = this.offers?.choice ?? options[0];
        if (best) {
            await this.playOption(best, {});
        } else if (this.offers?.hit) {
            await this.playHit();
        } else {
            // the break, or nothing found: straight at the nearest ball that may be hit
            const cue = state.balls.find(ball => ball.type === 'white')!;
            const ball = state.balls.filter(each => each.legalFirst).sort((a, b) => Math.hypot(a.x - cue.x, a.y - cue.y) - Math.hypot(b.x - cue.x, b.y - cue.y))[0];
            if (ball) {
                await this.play({ aimAt: { x: ball.x, y: ball.y }, power: state.notes[this.setup.player].some(note => note.kind === 'break') ? 90 : 25 }, { ball: ball.id });
            }
        }
        this.reminders = 0;
    }

    private async state(): Promise<ApiState | null> {
        const answer = await this.setup.game<{ state: ApiState }>('getState', undefined, this.setup.player);
        return answer.ok ? answer.state : null;
    }

    /** The turn in words, with what there is to play; null: not the turn of the player */
    private async turnText(state: ApiState): Promise<string | null> {
        const { player, game, findOffers } = this.setup;
        if (!isTurnOf(state, player)) {
            return null;
        }
        this.offers = null;
        if (state.turn.phase !== 'question' && !state.notes[player].some(note => note.kind === 'break')) {
            this.offers = await findOffers(state, player);
            if (this.offers?.considered.length) {
                // the cue goes over them while the player thinks (SNKR-140)
                await game('consider', { shots: this.offers.considered }, player);
            }
        }
        const text = describeTurn(state, player, this.offers, this.lastShot, this.level);
        this.lastShot = null;
        return text;
    }

    private async runTool(name: string, args: Args): Promise<ToolAnswer> {
        const { player } = this.setup;
        switch (name) {
            case 'play': {
                const option = numberOf(args.option);
                if (option === 0 && this.offers?.hit) {
                    return this.playHit(args);
                }
                const pot = option === undefined ? undefined : optionsOf(this.offers)[option - 1];
                return pot ? this.playOption(pot, args) : failed('there is no option of this number: play one of your turn, or shoot');
            }
            case 'shoot':
                return this.shoot(args);
            case 'simulate':
                return this.simulate(args);
            case 'choose': {
                const answer = await this.free('choose', { index: numberOf(args.index) });
                if (!answer.ok) {
                    return failed(answer.error);
                }
                this.reminders = 0;
                // the game goes on from the answer in a moment
                await sleep(NEXT_TURN_TIME);
                return this.after([]);
            }
            case 'extend_clock':
            case 'concede': {
                const answer = await this.setup.game(name === 'concede' ? 'concede' : 'extendShotClock', undefined, player);
                return answer.ok ? { text: 'done' } : failed(answer.error);
            }
            default:
                return failed(`no tool ${name}`);
        }
    }

    private playOption(pot: OfferedPot, args: Args): Promise<ToolAnswer> {
        const power = numberOf(args.power) ?? pot.power;
        // the safety goes with the option as it stands: another power leaves the cue ball somewhere else
        const safety = typeof args.safety === 'boolean' ? args.safety : !!pot.onSafety && args.power === undefined && args.spin === undefined;
        const shot = { aimAt: pot.aim, power, spin: spinOf(args.spin ?? pot.spin), showFor: SHOW_OPTION, difficulty: pot.difficulty ?? Math.max(0.5, 1 - (pot.chance ?? 0)) };
        return this.play(shot, { place: pot.place, ball: pot.ball, pocket: pot.pocket, rails: pot.rails, safety, plan: planStep(pot), ...this.wordsOf(args, pot) });
    }

    private playHit(args: Args = {}): Promise<ToolAnswer> {
        const hit = this.offers!.hit!;
        return this.play({ aimAt: hit.aim, power: numberOf(args.power) ?? hit.power, spin: spinOf(args.spin), showFor: SHOW_OPTION, difficulty: 0.5 }, { ball: hit.ball, safety: true, ...this.wordsOf(args) });
    }

    private wordsOf(args: Args, pot?: OfferedPot): { why: string; next: unknown } {
        const why = typeof args.why === 'string' && args.why.trim() ? args.why.trim() : pot ? `${pot.name ?? pot.number ?? pot.ball} to ${pot.pocketName}` : 'a safety';
        return { why, next: args.next };
    }

    private async shoot(args: Args): Promise<ToolAnswer> {
        const state = await this.state();
        const aimAt = pointOf(args.aim);
        const power = numberOf(args.power);
        if (!state || !aimAt || power === undefined) {
            return failed('shoot needs aim (x and y) and power');
        }
        const ball = args.ball === undefined ? undefined : idOf(state, args.ball);
        if (ball === null) {
            return failed('ball: no such ball on the table');
        }
        const pocket = numberOf(args.pocket);
        const safety = args.safety === true;
        return this.play(
            { aimAt, power, spin: spinOf(args.spin), showFor: SHOW_OWN, difficulty: numberOf(args.difficulty) },
            {
                place: pointOf(args.place), ball, pocket, safety, pushOut: args.push_out === true,
                rails: Array.isArray(args.rails) ? args.rails.map(Number) : undefined,
                plan: ball === undefined ? undefined : { ball, ...(pocket === undefined ? {} : { pocket }), kind: safety || pocket === undefined ? 'safety' : 'pot' },
                ...this.wordsOf(args),
            },
        );
    }

    /** The cue ball placed, the declaration, the plan, the shot, and what came of it */
    private async play(shot: ApiShot, how: { place?: XY; ball?: number; pocket?: number; rails?: number[]; safety?: boolean; pushOut?: boolean; plan?: ApiPlanStep; why?: string; next?: unknown }): Promise<ToolAnswer> {
        const { player, game } = this.setup;
        const state = await this.state();
        if (!state) {
            return failed('no match is played');
        }
        if (how.place) {
            const placed = await this.free('placeCueBall', how.place);
            if (!placed.ok) {
                return failed(placed.error);
            }
        }
        const declared = await this.declare(state, how);
        if (declared) {
            return failed(declared);
        }
        if (how.plan) {
            const steps = planSteps(state, how.plan, how.next);
            const said = await game('say', { kind: 'plan', text: how.why || 'plan', plan: steps }, player);
            if (!said.ok && steps.length > 1) {
                await game('say', { kind: 'plan', text: how.why || 'plan', plan: [how.plan] }, player);
            }
        } else if (how.why) {
            await game('say', { kind: 'debug', text: how.why }, player);
        }
        const events: ApiEventWithSeq[] = [];
        const settled = new Promise<void>(resolve => {
            this.shot = { events, settled: resolve };
        });
        const shown = Object.fromEntries(Object.entries(shot).filter(([, value]) => value !== undefined));
        const played = await this.free('shoot', shown);
        if (!played.ok) {
            this.shot = null;
            return failed(played.error);
        }
        this.reminders = 0;
        await Promise.race([settled, sleep(SHOT_TIME)]);
        this.shot = null;
        return this.after(events);
    }

    /** What the rules ask for before the shot; the error, null: declared */
    private async declare(state: ApiState, { ball, pocket, rails, safety, pushOut }: { ball?: number; pocket?: number; rails?: number[]; safety?: boolean; pushOut?: boolean }): Promise<string | null> {
        const { callOptions, callRequired, pushOutAllowed } = state.turn;
        const run = async (cmd: string, args?: unknown): Promise<string | null> => {
            const answer = await this.free(cmd, args);
            return answer.ok ? null : answer.error;
        };
        if (pushOut && pushOutAllowed) {
            return run('callPushOut');
        }
        if (!callOptions) {
            return null;
        }
        if (callOptions.pocketChoice) {
            const chosen = pocket !== undefined && callOptions.pocketChoice.includes(pocket) ? pocket : callRequired ? callOptions.pocketChoice[0] : undefined;
            return chosen === undefined ? null : run('call', { pocket: chosen });
        }
        if (safety && callOptions.safety) {
            return run('callSafety');
        }
        if (ball === undefined || callOptions.pocket && pocket === undefined) {
            // nothing meant to go in: a safety where it can be called, else the shot is played without a call
            if (callOptions.safety && !safety) {
                return run('callSafety');
            }
            return callRequired && ball !== undefined ? run('call', { ball, ...anyPocket(state, ball) }) : null;
        }
        return run('call', { ball, pocket, ...(callOptions.rails ? { rails: rails ?? [] } : {}) });
    }

    /** What came of the shot, and the next turn when it is the player's again */
    private async after(events: readonly ApiEventWithSeq[]): Promise<ToolAnswer> {
        const { player } = this.setup;
        if (events.some(event => event.type === 'frameOver')) {
            // nobody hears it: the session has been stopped (forget)
            return { text: 'The frame is over.' };
        }
        const state = await this.state();
        const own = events.find((event): event is ShotCompleted => event.type === 'shotCompleted');
        const over = events.find(event => event.type === 'matchOver');
        const came = own && state ? `What came of it: ${describeShot(own, state, player)}.` : '';
        this.lastShot = null;
        if (over || !state) {
            return { text: [came, 'The match is over.'].filter(Boolean).join('\n') };
        }
        const turn = await this.turnText(state);
        return { text: [came, turn ?? 'Not your turn now: end your answer, a message will tell you.'].filter(Boolean).join('\n') };
    }

    private async simulate(args: Args): Promise<ToolAnswer> {
        const { player, game } = this.setup;
        const state = await this.state();
        const asked = Array.isArray(args.shots) ? args.shots as Args[] : [];
        if (!state || !asked.length) {
            return failed('give the shots');
        }
        const shots: SimulatedShot[] = [];
        for (const [index, each] of asked.entries()) {
            const aimAt = pointOf(each.aim);
            const power = numberOf(each.power);
            const ball = each.ball === undefined ? undefined : idOf(state, each.ball) ?? undefined;
            if (!aimAt || power === undefined) {
                return failed(`shot ${index + 1}: aim (x and y) and power`);
            }
            const place = pointOf(each.place);
            const call = { ball, pocket: numberOf(each.pocket), safety: each.safety === true || undefined, pushOut: each.push_out === true || undefined };
            shots.push({ aimAt, power, spin: spinOf(each.spin), ...(place ? { cueBallAt: place } : {}), ...(Object.values(call).some(value => value !== undefined) ? { call } : {}) });
        }
        const answer = await game<{ results: (SimulationResult | BlockedShot)[]; simulationsLeft?: number }>('simulate', { shots }, player);
        if (!answer.ok) {
            return failed(answer.error);
        }
        const cue = state.balls.findIndex(ball => ball.type === 'white');
        const lines = answer.results.map((result, index) => {
            if ('blocked' in result) {
                return `${index + 1}: the ${nameOf(state.balls[result.firstTouched])} is in the way`;
            }
            const at = result.balls[cue];
            return `${index + 1}: potted ${result.potted.map(id => nameOf(state.balls[id])).join(', ') || 'nothing'}; ${result.cueBallInHand ? 'cue ball in hand for the next player' : `cue ball stops at ${at.x.toFixed(1)},${at.y.toFixed(1)}`}; next ${result.winner !== null ? result.winner === player ? 'YOU WIN THE FRAME' : 'you lose the frame' : result.nextPlayer === player ? 'you' : 'the other player'}${result.message ? ` (${result.message})` : ''}`;
        });
        return { text: [...lines, ...(answer.simulationsLeft === undefined ? [] : [`${answer.simulationsLeft} simulations left before this shot.`])].join('\n') };
    }

    /** A command of the turn; while the players hold Claude back (SNKR-153) it waits */
    private async free(cmd: string, args?: unknown): Promise<ApiResult> {
        for (;;) {
            const answer = await this.setup.game(cmd, args, this.setup.player);
            if (answer.ok || !answer.error.startsWith('Claude is held back')) {
                return answer;
            }
            do {
                await sleep(300);
                if (this.stopped) {
                    return answer;
                }
            } while ((await this.state())?.turn.phase === 'held');
        }
    }
}

/** The id of the ball the player names: by its number in pool, by the id in snooker; null: none on the table */
function idOf(state: ApiState, name: unknown): number | null {
    const value = numberOf(typeof name === 'string' ? name.replace(/^.*#/, '') : name);
    const ball = state.balls.find(each => !each.potted && each.type !== 'white' && (state.table?.pool ? each.number : each.id) === value);
    return ball?.id ?? null;
}

/**
 * The shot and the balls after it as the steps of the plan; what cannot be read is left out. The place the next ball is
 * played from is where the cue ball stops after the step before.
 */
function planSteps(state: ApiState, first: ApiPlanStep, next: unknown): ApiPlanStep[] {
    const steps = [{ ...first }];
    (Array.isArray(next) ? next as Args[] : []).slice(0, 5).forEach(each => {
        const ball = idOf(state, each?.ball);
        const pocket = numberOf(each?.pocket);
        const from = pointOf(each?.cue_ball_from);
        if (ball !== null) {
            if (from) {
                steps[steps.length - 1].cueBallAt = from;
            }
            steps.push({ ball, ...(pocket === undefined ? {} : { pocket }) });
        }
    });
    return steps;
}

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}
