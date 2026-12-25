import { Point } from '../math/Point';
import type { Game } from '../table/Game';
import type { ApiPlanStep, ApiPlanStepAsked, ApiSay, ApiSayKind, ApiShot, XY } from '../api/types';
import { fail, idOfNumber, isXY } from './apiData';
import type { ApiFailure } from './apiData';

/*
 * Is the command of a player outside of the page a right one? What is wrong with it, in words.
 */

const EPSILON = 1e-9;

const SAY_KINDS: readonly ApiSayKind[] = ['debug', 'plan', 'comment', 'commentary'];
const PLAN_KINDS: readonly NonNullable<ApiPlanStep['kind']>[] = ['pot', 'safety', 'combo', 'break', 'bank', 'kick', 'carom'];
const MAX_TEXT = 2000;
const MAX_PLAN = 20;
const MAX_PATH = 1000;
/** The rails of a step of the plan (table.rails), the same numbers on a snooker table */
const RAILS: readonly number[] = [1, 2, 3, 4, 5, 6];
const MAX_RAILS = 4;
/** The longest ttl of a message: 10 minutes */
const MAX_TTL = 600000;

/** What is said, with the balls of the plan by their ids */
export function checkSay(say: Omit<ApiSay, 'plan'> & { plan?: ApiPlanStepAsked[] }, game: Game | null): ApiSay | { error: string } {
    if (typeof say !== 'object' || say === null || !SAY_KINDS.includes(say.kind)) {
        return { error: `kind is one of ${SAY_KINDS.join(', ')}` };
    }
    if (typeof say.text !== 'string' || !say.text.trim() || say.text.length > MAX_TEXT) {
        return { error: `text: 1 – ${MAX_TEXT} characters` };
    }
    if (say.ttl !== undefined && (typeof say.ttl !== 'number' || !(say.ttl > 0) || say.ttl > MAX_TTL)) {
        return { error: `ttl: 1 – ${MAX_TTL} ms` };
    }
    if (say.by !== undefined && !(say.kind === 'commentary' && Array.isArray(say.by) && say.by.length <= 2 && say.by.every(id => typeof id === 'string'))) {
        return { error: 'by: the ids of at most two commentators, only with the kind commentary' };
    }
    const checked: ApiSay = { kind: say.kind, text: say.text, ...(say.ttl === undefined ? {} : { ttl: say.ttl }), ...(say.by ? { by: [...say.by] } : {}) };
    if (say.kind !== 'plan') {
        return say.plan === undefined && say.cuePath === undefined ? checked : { error: 'plan and cuePath only with the kind plan' };
    }
    if (!Array.isArray(say.plan) || !say.plan.length || say.plan.length > MAX_PLAN) {
        return { error: `plan: 1 – ${MAX_PLAN} steps` };
    }
    if (!game) {
        return { error: 'no match is played' };
    }
    const balls = game.getBallSet().map(ball => ball);
    const objectBall = (id: unknown) => Number.isInteger(id) && balls[id as number] !== undefined && balls[id as number] !== game.getCueBall() && !balls[id as number].isPotted();
    const pockets = game.getTable().getTablePots().getPots().length;
    const plan: ApiSay['plan'] = [];
    for (const [index, step] of say.plan.entries()) {
        if (typeof step !== 'object' || step === null) {
            return { error: `plan ${index}: ball is the id of an object ball on the table` };
        }
        const numbered = step.number !== undefined;
        if (numbered && step.ball !== undefined) {
            return { error: `plan ${index}: ball (the id) or number (pool), not both` };
        }
        const ball = numbered ? idOfNumber(game, step.number) : step.ball;
        if (!objectBall(ball)) {
            return { error: numbered ? `plan ${index}: number is the number of an object ball on the table` : `plan ${index}: ball is the id of an object ball on the table` };
        }
        const via = numbered && Array.isArray(step.via) ? step.via.map(number => idOfNumber(game, number)) : step.via;
        if (step.pocket !== undefined && !(Number.isInteger(step.pocket) && step.pocket >= 0 && step.pocket < pockets)) {
            return { error: `plan ${index}: pocket is the id of a pocket (0 – ${pockets - 1})` };
        }
        if (step.cueBallAt !== undefined && !isXY(step.cueBallAt)) {
            return { error: `plan ${index}: cueBallAt needs the numbers x and y` };
        }
        if (step.kind !== undefined && !PLAN_KINDS.includes(step.kind)) {
            return { error: `plan ${index}: kind is one of ${PLAN_KINDS.join(', ')}` };
        }
        if (via !== undefined && (!Array.isArray(via) || !via.every(objectBall))) {
            return { error: `plan ${index}: via are the ${numbered ? 'numbers' : 'ids'} of object balls on the table` };
        }
        if (![step.rails, step.cueRails].every(rails => rails === undefined || (Array.isArray(rails) && rails.length <= MAX_RAILS && rails.every(rail => RAILS.includes(rail))))) {
            return { error: `plan ${index}: rails and cueRails are at most ${MAX_RAILS} rails of the table (${RAILS.join(', ')}), in order` };
        }
        plan.push({
            ball: ball as number,
            ...(step.pocket === undefined ? {} : { pocket: step.pocket }),
            ...(step.cueBallAt === undefined ? {} : { cueBallAt: { x: step.cueBallAt.x, y: step.cueBallAt.y } }),
            ...(step.kind === undefined ? {} : { kind: step.kind }),
            ...(via === undefined ? {} : { via: [...via] }),
            ...(step.rails === undefined ? {} : { rails: [...step.rails] }),
            ...(step.cueRails === undefined ? {} : { cueRails: [...step.cueRails] }),
        });
    }
    if (say.cuePath !== undefined && (!Array.isArray(say.cuePath) || say.cuePath.length > MAX_PATH || !say.cuePath.every(isXY))) {
        return { error: `cuePath: at most ${MAX_PATH} points x, y` };
    }
    return { ...checked, plan, ...(say.cuePath ? { cuePath: say.cuePath.map(point => ({ x: point.x, y: point.y })) } : {}) };
}

/**
 * @param from where the cue ball is put before the shot (simulations); the cue ball of the table otherwise
 */
export function checkShot(game: Game, shot: ApiShot, from?: XY): ApiFailure | null {
    if (typeof shot !== 'object' || shot === null || !isXY(shot.aimAt)) {
        return fail('aimAt needs the numbers x and y');
    }
    if (from !== undefined && !isXY(from)) {
        return fail('cueBallAt needs the numbers x and y');
    }
    const cueBall = from ? Point.create(from.x, from.y) : game.getCueBall().getPosition();
    if (cueBall.getDistance(Point.create(shot.aimAt.x, shot.aimAt.y)) < EPSILON) {
        return fail('aimAt is the cue ball itself');
    }
    if (typeof shot.power !== 'number' || !(shot.power > 0) || shot.power > 100) {
        return fail('power is 0 – 100 (% of the strongest shot)');
    }
    const spin = shot.spin;
    if (spin !== undefined && (!Number.isFinite(spin.forward) || !Number.isFinite(spin.side) || spin.forward ** 2 + spin.side ** 2 > 1 + EPSILON)) {
        return fail('spin: forward and side, forward² + side² ≤ 1');
    }
    if (shot.difficulty !== undefined && !(typeof shot.difficulty === 'number' && shot.difficulty >= 0 && shot.difficulty <= 1)) {
        return fail('difficulty is 0 – 1');
    }
    return null;
}
