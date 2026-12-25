import { toRaw } from 'vue';
import { Point } from '../math/Point';
import type { TableBall } from '../physics/TableBall';
import type { Game } from '../table/Game';
import type { Ball, FrameState, Shot, ShotCall, ShotOutcome } from '../rules';
import { isFoulMessage } from '../match/matchStats';
import { ballName } from '../commentary/commentaryDrawing';
import { shotCourse } from '../shots/shotCourse';
import { serializeTable } from '../shots/thoughtWays';
import type { ApiBall, ApiCall, ApiEvent, ApiExecutedShot, ApiRulesMessage, XY } from '../api/types';

/*
 * What the API of the players gives and takes, as plain JSON: the balls by their ids, the points as x and y.
 */

export interface ApiFailure {
    ok: false;
    error: string;
}

export function fail(error: string): ApiFailure {
    return { ok: false, error };
}

export function xy(point: Point): XY {
    return { x: point.getX(), y: point.getY() };
}

export function points(way: readonly XY[]): Point[] {
    return way.map(({ x, y }) => Point.create(x, y));
}

export function isXY(value: unknown): value is XY {
    return typeof value === 'object' && value !== null && Number.isFinite((value as XY).x) && Number.isFinite((value as XY).y);
}

/**
 * The data of the rules with the balls of the game as their ids.
 */
function withBallIds(value: unknown, ids: Map<TableBall, number>): unknown {
    if (Array.isArray(value)) {
        return value.map(each => withBallIds(each, ids));
    }
    if (typeof value === 'object' && value !== null) {
        const ball = ids.get(toRaw(value) as TableBall);
        if (ball !== undefined) {
            return ball;
        }
        return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, withBallIds(each, ids)]));
    }
    return value;
}

/** The id of the object ball with the number (pool; SNKR-110), -1 when there is none */
export function idOfNumber(game: Game, number: unknown): number {
    return Number.isInteger(number) && number !== 0
        ? game.getBallSet().map(ball => ball).findIndex(ball => ball !== game.getCueBall() && ball.getBallNumber() === number)
        : -1;
}

function ballIds(game: Game): Map<TableBall, number> {
    return new Map(game.getBallSet().map((ball, index) => [ball, index]));
}

export function serializeBalls(game: Game, frameState: FrameState | null): ApiBall[] {
    const cueBall = game.getCueBall();
    return game.getBallSet().map((ball, index) => ({
        id: index,
        type: ball.getBallType(),
        number: ball.getBallNumber(),
        x: ball.getPosition().getX(),
        y: ball.getPosition().getY(),
        radius: ball.getBallRadius(),
        potted: ball.isPotted(),
        legalFirst: !!frameState && ball !== cueBall && !ball.isPotted() && game.getRuleset().isBallOn(frameState, ball),
    }));
}

export function serializeCall(game: Game, call: ShotCall<TableBall> | null): ApiCall | null {
    if (!call) {
        return null;
    }
    const ids = ballIds(game);
    return {
        ball: call.ball ? ids.get(toRaw(call.ball)) : undefined,
        pocket: call.pocket,
        rails: call.rails ? [...call.rails] : undefined,
        safety: call.safety,
        pushOut: call.pushOut,
    };
}

/** How the balls went in the shot, in words (SNKR-176) */
export function courseOf(game: Game, shot: Shot): string[] {
    const ids = ballIds(game);
    const balls = serializeBalls(game, null);
    return shotCourse({
        events: shot.getLog().getEvents(),
        idOf: ball => ids.get(toRaw(ball) as TableBall)!,
        balls,
        names: balls.map(ballName),
        table: serializeTable(game),
        call: serializeCall(game, shot.getCall() as ShotCall<TableBall> | null),
    });
}

export function shotCompletedEvent(game: Game, shot: Shot, outcome: ShotOutcome<FrameState>, player: number, executed: ApiExecutedShot | null): ApiEvent {
    const ids = ballIds(game);
    const id = (ball: Ball | null): number | null => ball ? ids.get(toRaw(ball) as TableBall) ?? null : null;
    const message = outcome.message;
    return {
        type: 'shotCompleted',
        player,
        executed,
        potted: shot.getBallsPotted().map(ball => id(ball)).filter((each): each is number => each !== null),
        firstTouched: id(shot.getFirstTouched()),
        points: [...outcome.points],
        foul: isFoulMessage(message),
        message: message ? withBallIds(message, ids) as ApiRulesMessage : null,
        winner: outcome.winner,
    };
}
