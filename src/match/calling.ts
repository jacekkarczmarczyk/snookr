import { markRaw, toRaw } from 'vue';
import type { Point } from '../math/Point';
import type { TableBall } from '../physics/TableBall';
import type { Game } from '../table/Game';
import { railAt, railLines } from '../table/poolTable';
import type { CallMarks } from '../table/GameRenderer';
import { displaySettings } from './displaySettings';
import type { AskedShot, GameState } from './gameState';
import type { CallOptions, FrameState, ShotCall } from '../rules';

/*
 * The call of the next shot by the clicks on the table: the ball, the pocket, the rails.
 */

/** The marks of what a human has called blink so long and are gone (ms, SNKR-230); so long they are seen, then not */
export const CALL_BLINK_TIME = 1500;
const BLINK = 250;

/** Whether the marks are seen so long after the call (ms) */
export function areCallMarksLit(sinceCall: number): boolean {
    return sinceCall < CALL_BLINK_TIME && Math.floor(sinceCall / BLINK) % 2 === 0;
}

/** Everything the rules ask for is called */
function isComplete(options: CallOptions, call: ShotCall<TableBall>): boolean {
    if (options.pocketChoice) {
        return call.pocket !== undefined;
    }
    return !!call.ball && (!options.pocket || call.pocket !== undefined) && (!options.rails || !!call.rails?.length);
}

/**
 * The shot waits for its declaration (SNKR-155): the option is on and the ball (the pocket, the rails) is not called, nor a
 * safety or a push out instead. The table that is tried has no declarations.
 */
export function isCallMissing({ callOptions, call, trial }: Pick<GameState, 'callOptions' | 'call' | 'trial'>): boolean {
    return displaySettings.mustCall && !trial && !!callOptions && !call?.safety && !call?.pushOut && !(call && isComplete(callOptions, call as ShotCall<TableBall>));
}

/**
 * Calling: a click on an object ball calls it, a click on a pocket calls the pocket, a click on a rail (bank pool)
 * adds it to the called rails (on the last one again: takes it back); with everything called the clicks aim again.
 * When the rules ask for a pocket alone (the one-pocket breaker), a click on one of the pockets chooses it.
 * A call that was complete is changed (SNKR-230): another ball begins it anew, another pocket is for the same ball.
 *
 * @param called what is called already
 * @param position where on the table the click was
 * @returns null: nothing to call there
 */
export function pickCall(game: Game, state: FrameState, options: CallOptions, called: ShotCall<TableBall> | null, position: Point): { call: ShotCall<TableBall>; complete: boolean } | null {
    const pots = game.getTable().getTablePots().getPots();
    const pocket = pots.findIndex(pot => pot.getCenter().getDistance(position) <= pot.getRadius() * 1.5);
    if (options.pocketChoice) {
        // one-pocket: the pocket alone
        return options.pocketChoice.includes(pocket) ? { call: { pocket }, complete: true } : null;
    }
    // pool: any ball may be called (e.g. a combination); snooker: the nominated ball becomes the ball on
    const callable = (each: TableBall): boolean => options.pocket || game.getRuleset().isBallOn(state, each);
    const ball = game.getBallSet().unpotted().not(game.getCueBall())
        .filter(each => callable(each) && each.getPosition().getDistance(position) <= each.getBallRadius() * 1.2).first();
    const layout = game.getTable().getPoolLayout();
    const rail = options.rails && layout ? railAt(layout, position, game.getCueBall().getBallRadius() * 3) : null;
    // a ball called instead of a safety or a push out
    const call: ShotCall<TableBall> = called?.safety || called?.pushOut || ball && called && isComplete(options, called) ? {} : { ...called };
    if (ball) {
        call.ball = markRaw(ball);
        // the rails of another ball are called again
        call.rails = options.rails ? [] : undefined;
    } else if (options.pocket && pocket >= 0) {
        call.pocket = pocket;
    } else if (rail !== null && call.ball) {
        const rails = call.rails ?? [];
        call.rails = rails[rails.length - 1] === rail ? rails.slice(0, -1) : [...rails, rail];
    } else {
        return null;
    }
    return { call, complete: isComplete(options, call) };
}

/** The shot of a training pointed at for Claude (SNKR-233), and while pointing: the pockets to pick from */
export function getAskedMarks(game: Game, { ball, pocket, through, stage }: AskedShot): CallMarks {
    const balls = game.getBallSet().map(each => each);
    return {
        ball: ball === null ? null : balls[ball],
        through: through.map(id => balls[id]),
        pocket,
        pocketHints: stage === 'pointing' ? game.getTable().getTablePots().getPots().map((_, index) => index) : [],
        rails: [],
        railHints: [],
    };
}

/** What is called, and while calling: the pockets and the rails (bank pool) to pick from */
export function getCallMarks(game: Game, { call, calling, callOptions }: Pick<GameState, 'call' | 'calling' | 'callOptions'>): CallMarks {
    const table = game.getTable();
    const layout = table.getPoolLayout();
    const lines = layout ? railLines(layout) : {};
    const allPockets = table.getTablePots().getPots().map((_, index) => index);
    const pocketHints = callOptions?.pocketChoice ?? (callOptions?.pocket ? allPockets : []);
    return {
        ball: call?.ball ? toRaw(call.ball) : null,
        pocket: call?.pocket ?? null,
        pocketHints: calling ? pocketHints : [],
        rails: (call?.rails ?? []).map(rail => lines[rail]).filter(line => !!line),
        railHints: calling && callOptions?.rails ? Object.values(lines) : [],
    };
}
