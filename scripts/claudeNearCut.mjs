// The eye of a player of Claude at a cut with the cue ball very near the object ball (SNKR-146): the same for the game
// (src/claude/PlayerApi.ts) and for the chances told before the shot (claudeRoutes.mjs, claudePosition.mjs, snooker).

const DEG = Math.PI / 180;

/** From so many diameters between the balls on there is no error, and how strong it is: chosen with the numbers of nearCutError */
const REACH = 1.5;
const STRENGTH = 3;
/** A cue ball nearer to the contact than this (radii) is frozen to the ball: the ball goes where the centres point */
const FROZEN = 0.02;

/**
 * How wrong the direction of the object ball is judged, in the errors of the eye (degrees): grows with the cut and with the
 * balls nearer to each other, nothing on a straight pot or from REACH on. People see the angle worse the nearer the cue ball
 * is, but the error of the hand alone moves the contact less the nearer it is, so that near cuts were the easiest ones.
 * Measured (300 shots, the ball 25 diameters from a corner pocket, a cut of 45°, a gap of 1/4, 1/2, 1 diameter): club 99, 97,
 * 96 → 49, 58, 85 %, pro 100, 100, 100 → 62, 75, 98 %; from 8 diameters they pot 64 and 100 %.
 *
 * @param gap between the balls, diameters
 * @param sine of the cut
 */
export function nearCutError(gap, sine) {
    return STRENGTH * Math.max(0, 1 - Math.max(0, gap) / REACH) * sine;
}

/**
 * The degrees the aim is off, as the direction of the first ball on the way was misjudged by the error.
 *
 * @param direction of the shot, any length
 * @param balls the others on the table, of the same size
 * @param error the misjudgement for nearCutError 1 (degrees): asked for only when there is a near cut
 */
export function nearCutTurn(cueBall, direction, radius, balls, error) {
    const size = 2 * radius;
    const length = Math.hypot(direction.x, direction.y);
    const [dx, dy] = [direction.x / length, direction.y / length];
    let first = null;
    for (const ball of balls) {
        const [x, y] = [ball.x - cueBall.x, ball.y - cueBall.y];
        const along = x * dx + y * dy;
        // the side of the line of the shot the ball is on
        const off = dx * y - dy * x;
        if (along > 0 && Math.abs(off) < size) {
            const way = along - Math.sqrt(size * size - off * off);
            if (!first || way < first.way) {
                first = { x, y, off, way };
            }
        }
    }
    if (!first || first.way < FROZEN * radius) {
        return 0;
    }
    const between = Math.hypot(first.x, first.y);
    const sigma = nearCutError(between / size - 1, Math.abs(first.off) / size);
    if (!sigma) {
        return 0;
    }
    // the direction of the ball against the line of the centres; the cue ball reaches only the side of the ball it sees
    const centres = Math.atan2(first.y, first.x);
    const planned = Math.asin(first.off / size) + Math.atan2(dy, dx) - centres;
    const turned = Math.atan2(Math.sin(planned), Math.cos(planned));
    const most = Math.max(Math.abs(turned), 0.98 * Math.acos(size / between));
    const judged = centres + Math.max(-most, Math.min(most, turned + error() * sigma * DEG));
    const turn = Math.atan2(first.y - size * Math.sin(judged), first.x - size * Math.cos(judged)) - Math.atan2(dy, dx);
    return Math.atan2(Math.sin(turn), Math.cos(turn)) / DEG;
}
