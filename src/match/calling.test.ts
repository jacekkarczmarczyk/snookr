// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Point } from '../math/Point';
import type { TableBall } from '../physics/TableBall';
import { HUMAN } from '../players/seats';
import type { CallOptions, ShotCall } from '../rules';
import { snookerGame } from '../table/testing';
import { areCallMarksLit, CALL_BLINK_TIME, isCallMissing, pickCall } from './calling';
import { displaySettings } from './displaySettings';
import { GameController } from './GameController';

beforeEach(() => void (displaySettings.mustCall = true));
afterEach(() => {
    displaySettings.mustCall = false;
    vi.restoreAllMocks();
});

describe('the marks of the declaration on the table (SNKR-230)', () => {
    it('blink and are gone', () => {
        const seen = Array.from({ length: 80 }, (_, i) => areCallMarksLit(25 * i));
        expect(seen[0]).toBe(true);
        expect(seen.filter((lit, i) => lit !== seen[i - 1])).toHaveLength(6);
        expect(seen.slice(CALL_BLINK_TIME / 25)).not.toContain(true);
    });
});

describe('a declaration changed before the shot (SNKR-230)', () => {
    const game = snookerGame();
    const state = game.getRuleset().startFrame(0, []);
    const [one, other] = game.getBallSet().unpotted().not(game.getCueBall()).map(ball => ball);
    const pots = game.getTable().getTablePots().getPots();
    const picked = (options: CallOptions, call: ShotCall<TableBall>, position: Point, from = state) => {
        const { call: { ball, pocket }, complete } = pickCall(game, from, options, call, position)!;
        return [ball, pocket, complete];
    };

    it('pool: another ball waits for its pocket, another pocket is for the same ball', () => {
        const options = { pocket: true, safety: true };
        expect(picked(options, { ball: one, pocket: 2 }, other.getPosition())).toEqual([other, undefined, false]);
        expect(picked(options, { ball: one, pocket: 2 }, pots[3].getCenter())).toEqual([one, 3, true]);
        // not complete yet: the pocket was picked first
        expect(picked(options, { pocket: 2 }, other.getPosition())).toEqual([other, 2, true]);
    });

    // WPBSA S2 R12
    it('snooker: another colour takes the place of the nominated one', () => {
        const [blue, yellow] = ['blue', 'yellow'].map(color => game.getBallSet().filter(ball => ball.getBallType() === color).first()!);
        expect(picked({ pocket: false, safety: false }, { ball: blue }, yellow.getPosition(), { ...state, ballOn: { kind: 'anyColor' } } as typeof state)).toEqual([yellow, undefined, true]);
    });
});

describe('a shot that must be declared (SNKR-155)', () => {
    const ball = {} as TableBall;
    const missing = (callOptions: CallOptions | null, call: ShotCall<TableBall> | null = null, trial: 'free' | null = null) => isCallMissing({ callOptions, call, trial });

    // WPA 1.7: the ball and the pocket, or a safety; 6.5: no safety at 10-ball; 5.4: a push out
    it('waits for the ball and the pocket, a safety or a push out', () => {
        const options = { pocket: true, safety: true };
        expect([missing(options), missing(options, { ball }), missing(options, { pocket: 1 })]).toEqual([true, true, true]);
        expect([missing(options, { ball, pocket: 1 }), missing(options, { safety: true }), missing(options, { pushOut: true })]).toEqual([false, false, false]);
        // bank pool: the rails too (WPA 13)
        expect(missing({ ...options, rails: true }, { ball, pocket: 1, rails: [] })).toBe(true);
        expect(missing({ ...options, rails: true }, { ball, pocket: 1, rails: [2] })).toBe(false);
        // one-pocket: the pocket of the breaker
        expect(missing({ pocket: false, safety: false, pocketChoice: [4, 5] })).toBe(true);
        expect(missing({ pocket: false, safety: false, pocketChoice: [4, 5] }, { pocket: 4 })).toBe(false);
    });

    // WPBSA S2 R12: the ball nominated after a red and as the free ball
    it('waits for the colour in snooker and for the free ball', () => {
        const ruleset = snookerGame().getRuleset();
        const start = ruleset.startFrame(0, []);
        for (const ballOn of [{ kind: 'anyColor' }, { kind: 'freeBall', color: 'red' }]) {
            const options = ruleset.callOptions!({ ...start, ballOn } as typeof start);
            expect(missing(options)).toBe(true);
            expect(missing(options, { ball })).toBe(false);
        }
        // a red needs no nomination
        expect(missing(ruleset.callOptions!(start))).toBe(false);
    });

    it('is played as before without the option, without a declaration in the rules and on the table that is tried', () => {
        expect(missing(null)).toBe(false);
        expect(missing({ pocket: true, safety: true }, null, 'free')).toBe(false);
        displaySettings.mustCall = false;
        expect(missing({ pocket: true, safety: true })).toBe(false);
    });

    it('by the mouse: the clicks declare first, then the cue is taken; the cue ball in hand may be moved before', () => {
        const controller = new GameController();
        const canvas = document.createElement('canvas');
        document.body.append(canvas);
        const game = snookerGame();
        const target = game.getBallSet().unpotted().not(game.getCueBall()).first()!;
        let pointer = target.getPosition();
        let onCueBall = false;
        const cueTaken = vi.fn();
        vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(0);
        Object.assign(controller, {
            snookr: game,
            stateManager: { getStateOrFail: () => game.getRuleset().startFrame(0, []) },
            tableRenderer: { canvasElement: canvas, getPointer: () => pointer, getTablePosition: (point: Point) => point },
            tableController: { handleMouseDown: cueTaken, isPointerOnCueBall: () => onCueBall },
        });
        const state = controller.getGameState();
        state.seats = [HUMAN, HUMAN];
        state.currentPlayer = 0;
        state.callOptions = { pocket: true, safety: false };
        state.currentGameState = { playing: false, shooting: true, settingCueBall: true };
        const click = (at: Point) => {
            pointer = at;
            canvas.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        };

        // the ghost ball and the lines of the aim come with the declaration (SNKR-226)
        const declaring = () => (controller as unknown as { isDeclaring: () => boolean }).isDeclaring();
        expect(declaring()).toBe(true);
        state.call = { safety: true };
        expect(declaring()).toBe(false);
        Object.assign(state, { call: null });

        // the empty cloth: nothing declared, nothing played, the pockets are marked to pick from
        click(Point.create(50, 90));
        expect([state.calling, state.call, cueTaken.mock.calls.length]).toEqual([true, null, 0]);
        onCueBall = true;
        state.calling = false;
        click(Point.create(50, 90));
        expect(cueTaken).toHaveBeenCalledTimes(1);
        onCueBall = false;

        click(target.getPosition());
        expect([!!state.call?.ball, state.calling, cueTaken.mock.calls.length]).toEqual([true, true, 1]);
        click(game.getTable().getTablePots().getPots()[2].getCenter());
        expect([state.call?.pocket, state.calling, cueTaken.mock.calls.length]).toEqual([2, false, 1]);
        expect(declaring()).toBe(false);
        click(Point.create(50, 90));
        expect(cueTaken).toHaveBeenCalledTimes(2);
        canvas.remove();
    });
});
