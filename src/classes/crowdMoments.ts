import type { Rails } from '../claude/cueBridge';
import { pocketAim } from '../claude/pocketAim';
import type { PocketMouth } from '../claude/pocketAim';
import type { XY } from '../claude/types';
import { BallSet, isSnookered } from '../rules';
import type { Shot } from '../rules';
import type { SnookrBall } from './SnookrBall';

/** A cut thinner than this is no clean pot */
const MAX_CUT = Math.cos(75 * Math.PI / 180);

const middle = ({ from, to }: PocketMouth): XY => ({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
const halfWidth = ({ from, to }: PocketMouth): number => Math.hypot(to.x - from.x, to.y - from.y) / 2;
const between = (a: XY, b: XY): number => Math.hypot(a.x - b.x, a.y - b.y);
const placeOf = (ball: SnookrBall): XY => ({ x: ball.getPosition().getX(), y: ball.getPosition().getY() });

/**
 * A pot missed by a fraction (SNKR-120), told as the balls roll: the ball played (the first one hit) goes to the jaws of
 * a pocket, or beside the mouth by at most half a ball, with its first cushion and comes out, or it stops in the mouth.
 */
export class NearMiss {
    private touchedCushion = false;
    /** The pocket the ball played has just missed: told once the ball is out of it (it may still drop) */
    private missed: PocketMouth | null = null;

    constructor(private readonly mouths: readonly PocketMouth[]) {
    }

    /**
     * One step of the shot.
     *
     * @param cushions where the ball was as it hit a cushion in this step
     * @returns whether the crowd sees now that the pot is missed by a fraction
     */
    step(ball: SnookrBall, cushions: readonly XY[]): boolean {
        if (ball.isPotted()) {
            this.missed = null;
            return false;
        }
        const radius = ball.getBallRadius();
        if (cushions.length && !this.touchedCushion) {
            this.touchedCushion = true;
            this.missed = this.mouths.find(mouth => between(cushions[0], middle(mouth)) <= halfWidth(mouth)
                || [mouth.from, mouth.to].some(tip => between(cushions[0], tip) <= Math.hypot(radius + mouth.radius, radius))) ?? null;
        }
        const place = placeOf(ball);
        if (ball.isStopped()) {
            const result = this.missed !== null || this.mouths.some(mouth => between(place, middle(mouth)) <= halfWidth(mouth));
            this.missed = null;
            return result;
        }
        if (this.missed && between(place, middle(this.missed)) > halfWidth(this.missed) + 2 * radius) {
            this.missed = null;
            return true;
        }
        return false;
    }
}

/** The ball leaves the way of another one from a to b free */
function isClear(a: XY, b: XY, radius: number, others: readonly SnookrBall[]): boolean {
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const length2 = dx * dx + dy * dy || 1;
    return others.every((other) => {
        const place = placeOf(other);
        const t = Math.max(0, Math.min(1, ((place.x - a.x) * dx + (place.y - a.y) * dy) / length2));
        return between({ x: a.x + t * dx, y: a.y + t * dy }, place) >= radius + other.getBallRadius();
    });
}

/** Some ball on goes straight into a pocket: the ways of the cue ball and of the ball free, the cut not too thin */
export function hasCleanPot(cueBall: SnookrBall, balls: readonly SnookrBall[], ballsOn: readonly SnookrBall[], mouths: readonly PocketMouth[]): boolean {
    const cue = placeOf(cueBall);
    return ballsOn.some((ball) => {
        const place = placeOf(ball);
        const others = balls.filter(other => other !== ball && other !== cueBall);
        return mouths.some((mouth) => {
            const aim = pocketAim(place, mouth, ball.getBallRadius());
            const length = between(place, aim) || 1;
            const [ux, uy] = [(aim.x - place.x) / length, (aim.y - place.y) / length];
            const reach = ball.getBallRadius() + cueBall.getBallRadius();
            const ghost = { x: place.x - ux * reach, y: place.y - uy * reach };
            const cut = ((ghost.x - cue.x) * ux + (ghost.y - cue.y) * uy) / (between(cue, ghost) || 1);
            return aim.clearance > 0 && cut >= MAX_CUT
                && isClear(place, aim, ball.getBallRadius(), others) && isClear(cue, ghost, cueBall.getBallRadius(), others);
        });
    });
}

/** The cue ball came off a cushion to the first ball it hit, as out of a snooker; whether the hit is legal is not told */
export function isOffCushion(shot: Shot<SnookrBall>): boolean {
    const contact = shot.getLog().getFirstContact();
    return !!contact && shot.getLog().getEvents().slice(0, contact.index).some(event => event.type === 'cushion' && event.ball.getBallType() === 'white');
}

/**
 * A ball potted as a double (bank: off a cushion that is not beside the pocket, so not only off the jaws) or as a kick
 * (the cue ball off a cushion first): the crowd applauds it more than a straight pot.
 *
 * @param pockets the centres of the pockets by their index
 */
export function isTrickPot(shot: Shot<SnookrBall>, pockets: readonly XY[], rails: Rails): boolean {
    const events = shot.getLog().getEvents();
    const away = Math.min(rails.x1 - rails.x0, rails.y1 - rails.y0) / 4;
    const potted = events.flatMap(event => event.type === 'pot' && event.ball.getBallType() !== 'white' ? [event] : []);
    const doubled = ({ ball, pot }: typeof potted[number]): boolean => events.some((event) => {
        if (event.type !== 'cushion' || event.ball !== ball) {
            return false;
        }
        // how far the pocket is from the line of the cushion hit, the nearest one to the ball then
        const [x, y] = [event.position.getX(), event.position.getY()];
        const pocket = pockets[pot];
        const [nearest] = [
            { gap: Math.abs(x - rails.x0), pocket: Math.abs(pocket.x - rails.x0) },
            { gap: Math.abs(x - rails.x1), pocket: Math.abs(pocket.x - rails.x1) },
            { gap: Math.abs(y - rails.y0), pocket: Math.abs(pocket.y - rails.y0) },
            { gap: Math.abs(y - rails.y1), pocket: Math.abs(pocket.y - rails.y1) },
        ].sort((a, b) => a.gap - b.gap);
        return nearest.pocket > away;
    });
    return potted.length > 0 && (isOffCushion(shot) || potted.some(doubled));
}

/**
 * The player left the other one nothing (SNKR-120): snookered on every ball on, or, when the player called a safety,
 * without a clean pot. A miss that happens to leave no pot is not told from a safety, so it gets no applause.
 *
 * @param balls the balls on the table with the cue ball
 * @param ballsOn the balls the other player may hit first
 */
export function isGoodSafety({ cueBall, balls, ballsOn, mouths, called }: {
    cueBall: SnookrBall; balls: readonly SnookrBall[]; ballsOn: readonly SnookrBall[]; mouths: readonly PocketMouth[]; called: boolean;
}): boolean {
    return ballsOn.length > 0
        && (isSnookered(new BallSet(balls), new BallSet(ballsOn)) || (called && !hasCleanPot(cueBall, balls, ballsOn, mouths)));
}
