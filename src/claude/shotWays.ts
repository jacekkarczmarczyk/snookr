import { FLAT_BALLS, FLAT_EVENT_SIZE, FLAT_POT } from '../classes/snookrFlatPhysics';
import type { SnookrGame } from '../classes/SnookrGame';
import { distance, momentAt } from '../drawing/geometry';
import type { Moment } from '../drawing/geometry';
import { playShot } from './simulateShot';
import type { SimulatedShot } from './simulateShot';

/** The ways of the balls of one shot, as the physics of the game rolls them (SNKR-164); t in physics steps */
export interface ShotWays {
    /** The cue ball till it hits the ball it has to (in a carom the last one); till the end when it hits none */
    cue: Moment[];
    /** The cue ball after that, till it stops */
    after: Moment[];
    /** The balls the shot is about in the order they are hit, the one to be potted last */
    balls: {
        /** The id in the game */
        id: number;
        way: Moment[];
        /** When it hits the next ball; the end for the last one */
        until: number;
        /** The first ball of a carom: the cue ball goes on from it to the next one */
        aside: boolean;
    }[];
    /** How far the fastest ball of the shot has gone, so that the balls can be shown at an even pace; its last t is the end */
    pace: { t: number; way: number }[];
    /** Followed to the end, not only as far as there was time */
    whole: boolean;
}

interface Hit {
    t: number;
    balls: [number, number];
    /** Where the hit is in the tracks of the two: the end of its step may be in them too, with the same t */
    places: [number, number];
}

/** A place of every ball every so many physics steps */
const EVERY = 6;

/** A shot that pots nothing is followed for so many lengths of the table */
const LONGEST = 3;

/**
 * Rolls the shot on copies of the balls: where its balls go. The balls it is about are read back from the ball potted
 * (when none is: the ball hit first) through those that sent it.
 *
 * @param length the length of the playing area
 * @param toContact only the cue ball till it hits a ball
 * @param outOfTime asked after the cue ball has hit a ball: the ways only as far as they are known by then (SNKR-170)
 */
export function shotWays(game: SnookrGame, shot: SimulatedShot, length: number, toContact = false, outOfTime: () => boolean = () => false): ShotWays {
    const cueBall = game.getBallSet().map(ball => ball).indexOf(game.getCueBall());
    const tracks: Moment[][] = game.getBallSet().map(() => []);
    const hits: Hit[] = [];
    const pots: { t: number; ball: number }[] = [];
    let read = 0;
    let stopped = 0;
    let before: Moment[] = [];
    let whole = true;
    playShot(game, shot, (flat, t) => {
        for (; read < flat.events.length; read += FLAT_EVENT_SIZE) {
            const [kind, ball, other, x1, y1, x2, y2] = flat.events.slice(read, read + FLAT_EVENT_SIZE);
            // a ball potted: where it was a step before
            tracks[ball].push(kind === FLAT_POT ? { ...before[ball], t } : { x: x1, y: y1, t });
            if (kind === FLAT_BALLS) {
                tracks[other].push({ x: x2, y: y2, t });
                hits.push({ t, balls: [ball, other], places: [tracks[ball].length - 1, tracks[other].length - 1] });
            } else if (kind === FLAT_POT && ball !== cueBall) {
                pots.push({ t, ball });
            }
        }
        before = tracks.map((_, id) => ({ x: flat.x[id], y: flat.y[id], t }));
        stopped = t;
        if (t % EVERY === 0 || flat.allStopped()) {
            tracks.forEach((track, id) => !flat.potted[id] && track.push(before[id]));
            whole = flat.allStopped() || !hits.length || !outOfTime();
        }
        return whole && !(toContact && hits.length);
    });

    const pot = pots.length ? pots[0] : null;
    const { contact, links } = chainOf(hits, cueBall, pot && pot.ball);
    if (toContact && contact) {
        const cue = tracks[cueBall].slice(0, contact.places[contact.balls.indexOf(cueBall)] + 1);
        return { cue, after: [], balls: [], pace: paceOf([cue], contact.t, Infinity), whole: true };
    }
    const pace = paceOf([cueBall, ...links.filter(({ aside }) => !aside).map(({ id }) => id)].map(id => tracks[id]), pot?.t ?? stopped, pot ? Infinity : LONGEST * length);
    const end = pace[pace.length - 1].t;
    const place = contact && contact.places[contact.balls.indexOf(cueBall)];
    return {
        cue: place === null ? tracks[cueBall].filter(({ t }) => t <= end) : tracks[cueBall].slice(0, place + 1),
        after: place === null ? [] : tracks[cueBall].slice(place),
        balls: links.map(({ id, aside, until }) => ({ id, aside, until: Math.min(until ?? end, end), way: tracks[id].filter(({ t }) => t <= end) })),
        pace,
        whole,
    };
}

/** How long the balls of the shot are shown rolling (ms): the longer the way the longer, never as long as they roll */
export function rollTime({ pace }: ShotWays, length: number): number {
    return Math.min(2600, 500 + 1260 * pace[pace.length - 1].way / length);
}

/** The balls from the first one the cue ball sends off to the one potted, and when the cue ball does it */
function chainOf(hits: readonly Hit[], cueBall: number, potted: number | null): { contact: Hit | null; links: { id: number; aside: boolean; until: number | null }[] } {
    // the first hit of a ball at rest sends it off
    const firstHit = (id: number) => hits.find(({ balls }) => balls.includes(id));
    const otherOf = ({ balls }: Hit, id: number): number => balls[0] === id ? balls[1] : balls[0];
    const start = firstHit(cueBall);
    if (!start) {
        return { contact: null, links: [] };
    }
    const first = { id: otherOf(start, cueBall), aside: false, until: null };
    const links: { id: number; aside: boolean; until: number | null }[] = [];
    let next = { ...first, id: potted ?? first.id, until: null as number | null };
    for (;;) {
        const hit = firstHit(next.id);
        // balls that touched before the shot may send each other: only the ball hit first is told
        if (!hit || links.some(({ id }) => id === next.id)) {
            return { contact: start, links: [first] };
        }
        links.unshift(next);
        const sender = otherOf(hit, next.id);
        if (sender === cueBall) {
            // the cue ball hit another ball before: a carom
            return { contact: hit, links: next.id === first.id ? links : [{ ...first, aside: true }, ...links] };
        }
        next = { id: sender, aside: false, until: hit.t };
    }
}

function paceOf(tracks: readonly Moment[][], end: number, longest: number): ShotWays['pace'] {
    const pace = [{ t: 0, way: 0 }];
    let last = tracks.map(track => momentAt(track, 0));
    for (let t = EVERY; t < end + EVERY && pace[pace.length - 1].way < longest; t += EVERY) {
        const now = Math.min(t, end);
        const places = tracks.map(track => momentAt(track, now));
        pace.push({ t: now, way: pace[pace.length - 1].way + Math.max(...places.map((place, index) => distance(place, last[index]))) });
        last = places;
    }
    return pace;
}
