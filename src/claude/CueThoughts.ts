import { carriedAt, carryTime } from './carry';
import type { CarriedBall } from './carry';
import type { ApiSpin, XY } from '../api/types';

/** A shot the player thinks about: where the cue ball would go, with what spin */
export interface CueThought {
    aimAt: XY;
    /** % of the strongest shot; left out: not known yet */
    power?: number;
    spin?: ApiSpin;
    /** The cue ball in hand: from this place (SNKR-162); left out: from where it is */
    cueBallAt?: XY;
}

export interface CueThoughtsHost {
    /** Where the cue ball is; null: the player may not play any more (the thinking ends) */
    cueBall(): XY | null;
    /**
     * Shows the cue aimed at the point, the tip drawn back by pull ball radii
     *
     * @param since when the cue came to stand at the shot (performance.now()); null: it is on its way to it
     */
    show(thought: CueThought, pull: number, since: number | null): void;
    /** How long the shot has to be seen (ms) with the balls that go in it (SNKR-164) */
    lasts(thought: CueThought): number;
    /** No cue on the table: the cue ball is carried */
    hide(): void;
    /** The cue ball in hand is seen there, though it is not put there; null: where it is */
    carry(ball: CarriedBall | null): void;
    random(): number;
}

/** The times (ms) and the lengths (ball radii) of one thought shown */
const TIMES = { frame: 25, swing: 350, look: 350, stroke: 260, length: 1.4, strokes: 2, rest: 250, idle: 1400 };
/** The thoughts the player comes back to while nothing new comes */
const KEPT = 6;
/** Of one list of shots so many are shown, spread over it */
const SHOWN = 4;
/** Shots closer than this (degrees) with the same spin look the same */
const SAME = 0.4;
/** Places of the cue ball closer than this (table units) are the same place */
const SAME_PLACE = 0.5;

/**
 * The cue while Claude thinks (SNKR-140): it goes from one tried shot to the next and feathers a little at each. The
 * tries come faster than the cue can show them: it ends the one it is at and goes on with the newest, those between are
 * left out. With nothing new it comes back to the last ones, slower, as a player who weighs them. With the cue ball in
 * hand the ball is carried to the place of each shot first (SNKR-162); only its picture: it is not put there.
 */
export class CueThoughts {
    private next: CueThought[] = [];
    private kept: CueThought[] = [];
    /** The run now (null: none); a new one makes the old one stop */
    private run: object | null = null;
    /** Where the cue ball in hand is seen; null: where it is */
    private place: XY | null = null;
    /** When the cue came to stand at the shot shown now */
    private since = 0;

    constructor(private readonly host: CueThoughtsHost) {
    }

    /** The shots tried now, the newest list in place of what still waits */
    add(thoughts: readonly CueThought[]): void {
        const cueBall = this.host.cueBall();
        if (!cueBall || !thoughts.length) {
            return;
        }
        const different = thoughts.filter((thought, index) => !thoughts.slice(0, index).some(other => alike(cueBall, thought, other)));
        const step = Math.max(1, different.length / SHOWN);
        this.next = different.filter((_, index) => Math.floor(index / step) !== Math.floor((index - 1) / step)).slice(0, SHOWN);
        if (this.next.some(thought => thought.cueBallAt)) {
            // the looks from where the cue ball lay before are over, at once
            this.kept = this.kept.filter(thought => thought.cueBallAt);
            if (!this.place) {
                this.run = null;
            }
        }
        if (!this.run) {
            this.start();
        }
    }

    private start(): void {
        this.run = {};
        void this.think(this.run);
    }

    /** The shot thought about from the place, the last one */
    from(place: XY): CueThought | null {
        return [...this.next, ...this.kept].filter(({ cueBallAt }) => cueBallAt && apart(cueBallAt, place) < SAME_PLACE).at(-1) ?? null;
    }

    /** The cue ball was put to another place: the thinking ends, the ball is seen where it was till it is carried there */
    placed(before: XY): void {
        this.stop();
        this.place ??= before;
    }

    /** The cue ball seen elsewhere is carried to where it is, unless the thinking goes on and does it */
    async settle(): Promise<void> {
        if (!this.place || this.run) {
            return;
        }
        const run = {};
        this.run = run;
        const there = await this.carryTo(run, undefined);
        if (this.run !== run) {
            return;
        }
        this.run = null;
        if (!there) {
            this.release();
        } else if (this.next.length) {
            this.start();
        }
    }

    /** The cue ball is seen where it is, at once */
    release(): void {
        if (this.place) {
            this.place = null;
            this.host.carry(null);
        }
    }

    /** The end of the thinking, at once: the shot is played, the turn is over */
    stop(): void {
        this.run = null;
        this.next = [];
        this.kept = [];
    }

    private async think(run: object): Promise<void> {
        let at: CueThought | null = null;
        for (;;) {
            const fresh = this.next.shift();
            const thought: CueThought | null = fresh ?? this.remembered(at);
            if (fresh) {
                this.kept = [...this.kept, fresh].slice(-KEPT);
            }
            const place = this.place;
            if (!thought || !await this.carryTo(run, thought.cueBallAt) || !await this.showThought(run, this.place === place ? at : null, thought)) {
                break;
            }
            at = thought;
            // new shots do not wait for the end of the rest, only till the balls of this one have gone
            const seen = (): boolean => performance.now() - this.since >= this.host.lasts(thought);
            for (let waited = 0; (waited < (this.next.length ? TIMES.rest : TIMES.idle) || !seen()) && this.run === run && this.host.cueBall(); waited += TIMES.frame) {
                this.host.show(at, 0, this.since);
                await sleep(TIMES.frame);
            }
        }
        if (this.run === run) {
            this.stop();
            this.release();
        }
    }

    /** The cue ball is carried to the place (undefined: where it is); false: the thinking is over */
    private async carryTo(run: object, to: XY | undefined): Promise<boolean> {
        const cueBall = this.host.cueBall();
        if (!cueBall) {
            return false;
        }
        const from = this.place ?? cueBall;
        if (apart(from, to ?? cueBall) > 0.01) {
            this.host.hide();
            const carried = await this.frames(run, carryTime(from, to ?? cueBall), (part, now) => {
                const ball = carriedAt(from, to ?? now, part);
                this.place = ball.under;
                this.host.carry(ball);
            });
            if (!carried) {
                return false;
            }
            this.place = to ?? cueBall;
        }
        if (!to) {
            this.release();
        }
        return true;
    }

    /** Paints for the time; false: the thinking is over */
    private async frames(run: object, ms: number, paint: (part: number, cueBall: XY) => void): Promise<boolean> {
        const count = Math.round(ms / TIMES.frame);
        for (let frame = 1; frame <= count; frame++) {
            const cueBall = this.run === run ? this.host.cueBall() : null;
            if (!cueBall) {
                return false;
            }
            paint(frame / count, cueBall);
            await sleep(TIMES.frame);
        }
        return this.run === run;
    }

    private remembered(at: CueThought | null): CueThought | null {
        const others = this.kept.filter(each => each !== at);
        return others[Math.floor(this.host.random() * others.length)] ?? at;
    }

    /** The cue swings over to the shot, stands, feathers; false: the thinking is over */
    private async showThought(run: object, from: CueThought | null, thought: CueThought): Promise<boolean> {
        const { cueBallAt } = thought;
        const frames = (ms: number, paint: (part: number, cueBall: XY) => void): Promise<boolean> => this.frames(run, ms, paint);
        const swung = !from || from === thought || await frames(TIMES.swing, (part, cueBall) => {
            this.host.show({ aimAt: between(cueBallAt ?? cueBall, from.aimAt, thought.aimAt, (1 - Math.cos(Math.PI * part)) / 2), spin: thought.spin, ...(cueBallAt ? { cueBallAt } : {}) }, 0, null);
        });
        this.since = performance.now();
        return swung
            && await frames(TIMES.look, () => this.host.show(thought, 0, this.since))
            && await frames(2 * TIMES.stroke * TIMES.strokes, part => this.host.show(thought, TIMES.length * (1 - Math.cos(2 * Math.PI * TIMES.strokes * part)) / 2, this.since));
    }
}

/** The point on the way of the aim around the cue ball, the shorter way round */
function between(cueBall: XY, from: XY, to: XY, part: number): XY {
    const start = Math.atan2(from.y - cueBall.y, from.x - cueBall.x);
    const turn = angleBetween(cueBall, from, to);
    const distance = Math.hypot(from.x - cueBall.x, from.y - cueBall.y) * (1 - part) + Math.hypot(to.x - cueBall.x, to.y - cueBall.y) * part;
    return { x: cueBall.x + distance * Math.cos(start + turn * part), y: cueBall.y + distance * Math.sin(start + turn * part) };
}

/** −π … π */
function angleBetween(cueBall: XY, from: XY, to: XY): number {
    const turn = Math.atan2(to.y - cueBall.y, to.x - cueBall.x) - Math.atan2(from.y - cueBall.y, from.x - cueBall.x);
    return Math.atan2(Math.sin(turn), Math.cos(turn));
}

const apart = (one: XY, other: XY): number => Math.hypot(one.x - other.x, one.y - other.y);

function alike(cueBall: XY, one: CueThought, other: CueThought): boolean {
    const place = one.cueBallAt ?? cueBall;
    return apart(place, other.cueBallAt ?? cueBall) < SAME_PLACE
        && Math.abs(angleBetween(place, one.aimAt, other.aimAt)) * 180 / Math.PI < SAME
        && Math.hypot((one.spin?.forward ?? 0) - (other.spin?.forward ?? 0), (one.spin?.side ?? 0) - (other.spin?.side ?? 0)) < 0.2;
}

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}
