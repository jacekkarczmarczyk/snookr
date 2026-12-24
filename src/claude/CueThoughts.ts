import type { ApiSpin, XY } from './types';

/** A shot the player thinks about: where the cue ball would go, with what spin */
export interface CueThought {
    aimAt: XY;
    spin?: ApiSpin;
}

export interface CueThoughtsHost {
    /** Where the cue ball is; null: the player may not play any more (the thinking ends) */
    cueBall(): XY | null;
    /** Shows the cue aimed at the point, the tip drawn back by pull ball radii; swinging: on its way to the next shot */
    show(thought: CueThought, pull: number, swinging?: boolean): void;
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

/**
 * The cue while Claude thinks (SNKR-140): it goes from one tried shot to the next and feathers a little at each. The
 * tries come faster than the cue can show them: it ends the one it is at and goes on with the newest, those between are
 * left out. With nothing new it comes back to the last ones, slower, as a player who weighs them.
 */
export class CueThoughts {
    private next: CueThought[] = [];
    private kept: CueThought[] = [];
    /** The run now (null: none); a new one makes the old one stop */
    private run: object | null = null;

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
        if (!this.run) {
            this.run = {};
            void this.think(this.run);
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
            if (!thought || !await this.showThought(run, at, thought)) {
                break;
            }
            at = thought;
            // new shots do not wait for the end of the rest; the lines of the shot move all the time (SNKR-152)
            for (let waited = 0; waited < (this.next.length ? TIMES.rest : TIMES.idle) && this.run === run && this.host.cueBall(); waited += TIMES.frame) {
                this.host.show(at, 0);
                await sleep(TIMES.frame);
            }
        }
        if (this.run === run) {
            this.stop();
        }
    }

    private remembered(at: CueThought | null): CueThought | null {
        const others = this.kept.filter(each => each !== at);
        return others[Math.floor(this.host.random() * others.length)] ?? at;
    }

    /** The cue swings over to the shot, stands, feathers; false: the thinking is over */
    private async showThought(run: object, from: CueThought | null, thought: CueThought): Promise<boolean> {
        const frames = async (ms: number, paint: (part: number, cueBall: XY) => void): Promise<boolean> => {
            const count = Math.round(ms / TIMES.frame);
            for (let frame = 1; frame <= count; frame++) {
                const cueBall = this.run === run ? this.host.cueBall() : null;
                if (!cueBall) {
                    return false;
                }
                paint(frame / count, cueBall);
                await sleep(TIMES.frame);
            }
            return true;
        };
        const swung = !from || from === thought || await frames(TIMES.swing, (part, cueBall) => {
            this.host.show({ aimAt: between(cueBall, from.aimAt, thought.aimAt, (1 - Math.cos(Math.PI * part)) / 2), spin: thought.spin }, 0, true);
        });
        return swung
            && await frames(TIMES.look, () => this.host.show(thought, 0))
            && await frames(2 * TIMES.stroke * TIMES.strokes, part => this.host.show(thought, TIMES.length * (1 - Math.cos(2 * Math.PI * TIMES.strokes * part)) / 2));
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

function alike(cueBall: XY, one: CueThought, other: CueThought): boolean {
    return Math.abs(angleBetween(cueBall, one.aimAt, other.aimAt)) * 180 / Math.PI < SAME
        && Math.hypot((one.spin?.forward ?? 0) - (other.spin?.forward ?? 0), (one.spin?.side ?? 0) - (other.spin?.side ?? 0)) < 0.2;
}

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}
