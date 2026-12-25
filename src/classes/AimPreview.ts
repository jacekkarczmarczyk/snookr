import { ghostOf, THOUGHT_POWER, thoughtWays } from '../claude/thoughtWays';
import type { ThoughtWays } from '../claude/thoughtWays';
import type { XY } from '../drawing';
import { thoughtDrawn, thoughtTime } from '../drawing/thoughtPainter';
import type { ThoughtLook } from '../drawing/thoughtPainter';
import type { Point } from './Point';
import type { SnookrGame } from './SnookrGame';
import type { ThoughtOnTable } from './SnookrRenderer';

/** ms between two runs of the balls */
const PAUSE = 500;

/** ms to find the ways while the aim changes, so that the cue goes smoothly: what is not known by then is not shown */
const TIME = 3;

/** ms: the aim stands for so long before the rest of the ways is found */
const REST = 120;

export interface AimShown {
    thought: ThoughtOnTable;
    /** Where the cue ball first touches a ball or a cushion, null: none, or so near that it would lie on the cue ball */
    ghost: Point | null;
    /** The picture changes also when the mouse stays */
    moving: boolean;
}

/**
 * Where the balls would go in the shot a human aims (SNKR-170), as Claude shows the shots it thinks about. How hard the
 * shot will be is known only when the cue strikes, so the balls go as in a shot of THOUGHT_POWER.
 */
export class AimPreview {
    private ways: ThoughtWays | null = null;
    private ghost: Point | null = null;
    /** What the ways were found for */
    private key = '';
    private changedAt = 0;
    private look: ThoughtLook | null = null;
    private since = 0;
    private last = 0;
    /** The part of the run of the balls done: they go on as the aim changes */
    private part = 0;

    /**
     * @param clock measures how long the ways take to find (ms)
     */
    constructor(private readonly clock: () => number = () => performance.now()) {}

    /** No shot is aimed */
    clear(): void {
        this.ways = null;
        this.look = null;
    }

    /** @param now performance.now() */
    show(game: SnookrGame, aimAt: XY, spin: { forward: number; side: number }, look: ThoughtLook, now: number): AimShown {
        if (look !== this.look) {
            this.look = look;
            this.since = this.last = now;
            this.part = 0;
        }
        const balls = game.getBallSet().map(ball => ball.isPotted() ? '' : `${ball.getPosition().getX()},${ball.getPosition().getY()}`);
        const key = [aimAt.x, aimAt.y, spin.forward, spin.side, ...balls].join(';');
        if (!this.ways || key !== this.key) {
            const start = this.clock();
            this.ways = thoughtWays(game, { aimAt, power: THOUGHT_POWER, spin }, () => this.clock() - start > TIME);
            this.ghost = ghostOf(game, aimAt);
            this.changedAt = now;
            this.key = key;
        } else if (!this.ways.whole && now - this.changedAt >= REST) {
            this.ways = thoughtWays(game, { aimAt, power: THOUGHT_POWER, spin });
        }

        const { rolls } = this.ways;
        const drawn = thoughtDrawn(look, rolls);
        let shown = Math.min(now - this.since, drawn);
        if (drawn === Infinity) {
            const time = thoughtTime(look, rolls) + PAUSE;
            this.part = (this.part + (now - this.last) / time) % 1;
            shown = this.part * time;
        }
        this.last = now;
        return { thought: { ...this.ways, look, since: now - shown }, ghost: this.ghost, moving: shown < drawn || !this.ways.whole };
    }
}
