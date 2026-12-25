import type { RulesMessage } from '../rules';

/** The messages of the rules that tell a foul */
const FOUL_MESSAGES: ReadonlySet<RulesMessage['kind']> = new Set(['snookerFoul', 'poolFoul', 'illegalBreak', 'straightBreakFoul', 'breakFoulRerack']);

/** The message of the rules after a shot tells a foul (the 8 potted on the break with the cue ball too) */
export function isFoulMessage(message: RulesMessage | null | undefined): boolean {
    return !!message && (FOUL_MESSAGES.has(message.kind) || (message.kind === 'eightOnBreak' && message.withCueBall));
}

/** What one player did in a frame or in the match (SNKR-91) */
export interface PlayerStats {
    /** The shots played */
    shots: number;
    /** The shots that potted a ball for the player (no foul) */
    pottingShots: number;
    /** The balls potted for the player (no foul), the cue ball left out */
    balls: number;
    /** The points scored (snooker, the points games of pool), the points of the fouls of the opponent too */
    points: number;
    fouls: number;
    /** The best visit at the table in points (snooker) */
    bestBreak: number;
    /** The best visit at the table in balls (pool) */
    bestRun: number;
    /** The visits at the table */
    visits: number;
}

export interface FrameStats {
    /** The frame, from 1 */
    frame: number;
    winner: number;
    players: [PlayerStats, PlayerStats];
    /** How long the frame lasted (ms) */
    duration: number;
}

/** One shot as it counts for the statistics */
export interface StatsShot {
    player: number;
    /** The balls potted, the cue ball left out */
    potted: number;
    foul: boolean;
    /** The points the players got for the shot */
    points: readonly [number, number];
}

export function emptyStats(): PlayerStats {
    return { shots: 0, pottingShots: 0, balls: 0, points: 0, fouls: 0, bestBreak: 0, bestRun: 0, visits: 0 };
}

/**
 * The statistics of the match, frame by frame: told every shot and the end of every frame. A visit lasts while the
 * same player shoots without a foul; its break is the points and its run the balls potted in it.
 */
export class MatchStats {
    private readonly frames: FrameStats[] = [];
    private current: [PlayerStats, PlayerStats] = [emptyStats(), emptyStats()];
    private visit: { player: number; points: number; balls: number } | null = null;
    private frameStart: number;

    constructor(private readonly now: () => number = Date.now) {
        this.frameStart = now();
    }

    shot({ player, potted, foul, points }: StatsShot): void {
        const stats = this.current[player];
        if (this.visit?.player !== player) {
            this.visit = { player, points: 0, balls: 0 };
            stats.visits++;
        }
        stats.shots++;
        // the points of a foul go to the opponent
        stats.points += points[player];
        this.current[1 - player].points += points[1 - player];
        if (foul) {
            stats.fouls++;
            this.visit = null;
            return;
        }
        if (potted > 0) {
            stats.pottingShots++;
            stats.balls += potted;
        }
        this.visit.points += points[player];
        this.visit.balls += potted;
        stats.bestBreak = Math.max(stats.bestBreak, this.visit.points);
        stats.bestRun = Math.max(stats.bestRun, this.visit.balls);
    }

    /** The frame is over: its statistics, and the next frame starts from nothing */
    frameOver(winner: number): FrameStats {
        const frame: FrameStats = { frame: this.frames.length + 1, winner, players: this.current, duration: this.now() - this.frameStart };
        this.frames.push(frame);
        this.current = [emptyStats(), emptyStats()];
        this.visit = null;
        this.frameStart = this.now();
        return frame;
    }

    /** The frames played */
    getFrames(): readonly FrameStats[] {
        return this.frames;
    }

    /** The whole match for each player: the sums, the best break and run of all the frames */
    getMatch(): [PlayerStats, PlayerStats] {
        return [0, 1].map(player => this.frames.reduce((sum, frame) => {
            const stats = frame.players[player];
            return {
                shots: sum.shots + stats.shots,
                pottingShots: sum.pottingShots + stats.pottingShots,
                balls: sum.balls + stats.balls,
                points: sum.points + stats.points,
                fouls: sum.fouls + stats.fouls,
                bestBreak: Math.max(sum.bestBreak, stats.bestBreak),
                bestRun: Math.max(sum.bestRun, stats.bestRun),
                visits: sum.visits + stats.visits,
            };
        }, emptyStats())) as [PlayerStats, PlayerStats];
    }

    /** How long the frames took together (ms) */
    getDuration(): number {
        return this.frames.reduce((sum, frame) => sum + frame.duration, 0);
    }
}

/** The share of the shots that potted, 0 – 100 (null: no shots) */
export function potSuccess(stats: PlayerStats): number | null {
    return stats.shots ? Math.round(stats.pottingShots / stats.shots * 100) : null;
}

/** The game scores points (snooker, bank pool, 14.1): its statistics show the points and the breaks in points */
export function scoresPoints(stats: readonly PlayerStats[]): boolean {
    return stats.some(each => each.points > 0);
}
