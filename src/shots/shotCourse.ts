import type { ApiBall, ApiCall, ApiPocket, ApiTable, XY } from '../api/types';
import type { Ball, ShotEvent } from '../rules';
import { boundsOf } from './shotLines';

/** The shot of a finished game or of a simulation, as the course of it is told from */
export interface CourseShot<B extends Ball> {
    /** The log of the shot */
    events: readonly ShotEvent<B>[];
    /** The id of a ball of the log */
    idOf: (ball: B) => number;
    /** The balls after the shot, and their names, by the ids */
    balls: readonly ApiBall[];
    names: readonly string[];
    table: ApiTable;
    call: ApiCall | null;
}

/** A cushion hit by a ball: the jaw of a pocket, or the straight cushion so many diameters of the ball from the nearest pocket */
interface CushionHit {
    pocket: ApiPocket;
    jaw: boolean;
    away: number;
}

/** A miss is a near one up to so many diameters of the ball from the jaw of the pocket */
const NEAR = 3;
/** A ball that stops up to so many of its diameters from a pocket stops short of it */
const SHORT = 2.5;
/** So many object balls at the cushions: a break */
const SCATTERED = 4;

const far = (a: XY, b: XY): number => Math.hypot(a.x - b.x, a.y - b.y);
const cushions = (count: number): string => `${count} cushion${count === 1 ? '' : 's'}`;
const pocketName = ({ along, across }: ApiPocket): string => along[0] + across[0];

function hitAt(at: XY, table: ApiTable, radius: number): CushionHit {
    const { x0, x1, y0, y1 } = boundsOf(table);
    const nearest = table.pockets.map((pocket): CushionHit => {
        const { mouth } = pocket;
        if (!mouth) {
            return { pocket, jaw: false, away: Math.max(0, far(at, pocket) - pocket.radius) / (2 * radius) };
        }
        // on the round tip of the jaw the centre of the ball is the two radiuses from its centre, else along the straight cushion
        const reach = radius + mouth.radius;
        const tip = Math.min(far(at, mouth.from), far(at, mouth.to));
        return { pocket, jaw: tip < reach + 0.1, away: Math.sqrt(Math.max(0, tip ** 2 - reach ** 2)) / (2 * radius) };
    }).reduce((best, hit) => hit.away < best.away ? hit : best);
    // behind the line of the cushions there are only the jaws
    const behind = Math.min(at.x - x0, x1 - at.x, at.y - y0, y1 - at.y) < radius - 0.15;
    return { ...nearest, jaw: nearest.jaw || behind };
}

/**
 * How the balls went in a shot, in words for the commentator (SNKR-176): what anybody watching sees, but the table after
 * the shot does not tell. Whether a ball went in clean, off a cushion or off the jaw, how near a miss was, how many
 * cushions the cue ball took.
 */
export function shotCourse<B extends Ball>({ events, idOf, balls, names, table, call }: CourseShot<B>): string[] {
    const hits = new Map<number, CushionHit[]>();
    const potted: number[] = [];
    const isCue = (id: number): boolean => balls[id]?.type === 'white';
    let first: number | null = null;
    /** The cushions of the cue ball before it hits a ball, and after it */
    let [before, after] = [0, 0];
    for (const event of events) {
        if (event.type === 'balls') {
            const [a, b] = [idOf(event.ball1), idOf(event.ball2)];
            first ??= isCue(a) ? b : isCue(b) ? a : null;
        } else if (event.type === 'pot') {
            potted.push(idOf(event.ball));
        } else {
            const id = idOf(event.ball);
            const hit = hitAt({ x: event.position.getX(), y: event.position.getY() }, table, balls[id].radius);
            hits.set(id, [...hits.get(id) ?? [], hit]);
            if (isCue(id) && !hit.jaw) {
                if (first === null) {
                    before++;
                } else {
                    after++;
                }
            }
        }
    }

    const wayIn = (id: number): string => {
        const own = hits.get(id) ?? [];
        const count = own.filter(({ jaw }) => !jaw).length;
        return [...(count ? [`off ${cushions(count)}`] : []), ...(own.some(({ jaw }) => jaw) ? ['off the jaw'] : [])].join(' and ') || 'clean';
    };
    // in a break the first ball hit is not one that was to go in
    const scattered = [...hits.keys()].filter(id => !isCue(id)).length >= SCATTERED;
    const missed = call?.safety || call?.pushOut ? null : call?.ball ?? (scattered ? null : first);
    return [
        ...potted.filter(id => !isCue(id)).map(id => `${names[id]} went in ${wayIn(id)}`),
        ...(missed === null || potted.includes(missed) ? [] : [missWords(names[missed], balls[missed], hits.get(missed) ?? [], table, call)]),
        ...(before ? [`the cue ball off ${cushions(before)} before it hit a ball`] : []),
        ...(after ? [`the cue ball off ${cushions(after)} after the contact`] : []),
    ].filter(Boolean);
}

/** What happened in a shot, one after another; the pockets: lt mt rt lb mb rb, the cushions by their sides: x1 at the top, y0 on the left */
export type CourseEvent =
    | { type: 'hit'; balls: [string, string] }
    | { type: 'cushion'; ball: string; side: 'x0' | 'x1' | 'y0' | 'y1' }
    | { type: 'jaw'; ball: string; pocket: string }
    | { type: 'pot'; ball: string; pocket: string };

/** All of the shot in its order: a kick, a bank, a combination, a kiss, the pocket of each ball (SNKR-233) */
export function shotEvents<B extends Ball>({ events, idOf, balls, names, table }: Omit<CourseShot<B>, 'call'>): CourseEvent[] {
    const { x0, x1, y0, y1 } = boundsOf(table);
    return events.map((event): CourseEvent => {
        if (event.type === 'balls') {
            return { type: 'hit', balls: [names[idOf(event.ball1)], names[idOf(event.ball2)]] };
        }
        const id = idOf(event.ball);
        const ball = names[id];
        if (event.type === 'pot') {
            return { type: 'pot', ball, pocket: pocketName(table.pockets[event.pot]) };
        }
        const at = { x: event.position.getX(), y: event.position.getY() };
        const { jaw, pocket } = hitAt(at, table, balls[id].radius);
        if (jaw) {
            return { type: 'jaw', ball, pocket: pocketName(pocket) };
        }
        const [side] = ([['x0', at.x - x0], ['x1', x1 - at.x], ['y0', at.y - y0], ['y1', y1 - at.y]] as const).reduce((best, each) => each[1] < best[1] ? each : best);
        return { type: 'cushion', ball, side };
    });
}

/** Empty: nothing to tell, without a called pocket it may have been no attempt at all */
function missWords(name: string, ball: ApiBall, hits: readonly CushionHit[], { pockets }: ApiTable, call: ApiCall | null): string {
    const called = call?.pocket === undefined ? null : pockets[call.pocket];
    const jaw = hits.find(hit => hit.jaw && (!called || hit.pocket.id === called.id));
    if (jaw) {
        return `${name} hit the jaw of ${pocketName(jaw.pocket)} and stayed out`;
    }
    // a called bank misses with the cushion after those called
    const hit = hits.filter(each => !each.jaw)[call?.rails?.length ?? 0];
    if (!hit) {
        const short = pockets.find(pocket => far(ball, pocket) - pocket.radius < SHORT * 2 * ball.radius);
        return short && (!called || short.id === called.id) ? `${name} stopped short of ${pocketName(short)}` : '';
    }
    if (called && (hit.pocket.id !== called.id || hit.away >= NEAR)) {
        return `${name} missed ${pocketName(called)} by far`;
    }
    return hit.away < NEAR ? `${name} missed ${pocketName(hit.pocket)} by ${hit.away < 1 ? 'a hair' : hit.away < 2 ? 'a ball' : 'two balls'}` : '';
}
