// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Point } from '../math/Point';
import type { TableBall } from '../physics/TableBall';
import { HUMAN } from '../players/seats';
import type { Seat } from '../players/seats';
import type { CallOptions, ShotCall } from '../rules';
import { snookerGame } from '../table/testing';
import { getCallMarks, isCallMissing } from './calling';
import { displaySettings } from './displaySettings';
import { GameController } from './GameController';

beforeEach(() => void (displaySettings.mustCall = true));
afterEach(() => {
    displaySettings.mustCall = false;
    vi.restoreAllMocks();
});

describe('the marks of the declaration on the table (SNKR-226)', () => {
    const game = snookerGame();
    const ball = game.getBallSet().unpotted().not(game.getCueBall()).first()!;
    const callOptions = { pocket: true, safety: true };
    const marked = (call: ShotCall<TableBall>, calling: boolean, seat: Seat = HUMAN) => {
        const marks = getCallMarks(game, { call, calling, callOptions, seats: [seat, HUMAN], currentPlayer: 0 });
        return [marks.ball !== null, marks.pocket];
    };

    it('a human aims with the pocket marked alone; the ball is marked while calling and where no pocket is called', () => {
        expect(marked({ ball }, true)).toEqual([true, null]);
        expect(marked({ ball, pocket: 2 }, true)).toEqual([true, 2]);
        expect(marked({ ball, pocket: 2 }, false)).toEqual([false, 2]);
        // snooker: the nominated colour
        expect(marked({ ball }, false)).toEqual([true, null]);
    });

    it('both are marked for the shot of Claude', () => {
        expect(marked({ ball, pocket: 2 }, false, { kind: 'claude', level: 'pro' })).toEqual([true, 2]);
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
