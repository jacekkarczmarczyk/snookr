import { markRaw, toRaw } from 'vue';
import type { Point } from '../math/Point';
import type { TableBall } from '../physics/TableBall';
import type { Game } from '../table/Game';
import { railAt, railLines } from '../table/poolTable';
import type { CallMarks } from '../table/GameRenderer';
import { isClaudeSeat } from '../players/seats';
import { displaySettings } from './displaySettings';
import type { GameState } from './gameState';
import type { CallOptions, FrameState, ShotCall } from '../rules';

/*
 * The call of the next shot by the clicks on the table: the ball, the pocket, the rails.
 */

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
    const call: ShotCall<TableBall> = called?.safety || called?.pushOut ? {} : { ...called };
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

/**
 * What is called, and while calling: the pockets and the rails (bank pool) to pick from. Once a human has called the
 * pocket the ball is marked no more: its ring would lie under the ghost ball they aim with (SNKR-226).
 */
export function getCallMarks(game: Game, { call, calling, callOptions, seats, currentPlayer }: Pick<GameState, 'call' | 'calling' | 'callOptions' | 'seats' | 'currentPlayer'>): CallMarks {
    const table = game.getTable();
    const layout = table.getPoolLayout();
    const lines = layout ? railLines(layout) : {};
    const allPockets = table.getTablePots().getPots().map((_, index) => index);
    const pocketHints = callOptions?.pocketChoice ?? (callOptions?.pocket ? allPockets : []);
    const aims = !calling && call?.pocket !== undefined && !isClaudeSeat(seats[currentPlayer]);
    return {
        ball: call?.ball && !aims ? toRaw(call.ball) : null,
        pocket: call?.pocket ?? null,
        pocketHints: calling ? pocketHints : [],
        rails: (call?.rails ?? []).map(rail => lines[rail]).filter(line => !!line),
        railHints: calling && callOptions?.rails ? Object.values(lines) : [],
    };
}
