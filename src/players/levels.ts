interface XY {
    x: number;
    y: number;
}

/** A shot as asked and as the hand plays it (ApiExecutedShot) */
export interface PlayedShot {
    aimAt: XY;
    power: number;
    spin: { forward: number; side: number };
}

/**
 * The levels of Claude as a player. The thinking of Claude happens outside of the game, so the level is kept by the
 * game: it spoils the execution of every shot of the player (the cue does not go exactly where it was aimed), and it
 * gives how many shots the player may simulate before a shot (SNKR-65: the level is the budget and the hand together).
 */
export type ClaudeLevelId = 'amateur' | 'club' | 'pro' | 'master' | 'efren';

export interface ClaudeLevel {
    id: ClaudeLevelId;
    /** The error of the direction of the shot (standard deviation, degrees) for a soft shot without side spin */
    aimSigma: number;
    /** How much a hard shot spoils the aim: the error × (1 + aimPerPower) at full power */
    aimPerPower: number;
    /**
     * The error of the eye (SNKR-139): how wrong the player judges the angle a ball leaves a cushion at (standard
     * deviation, degrees at 45°, each cushion by itself), and the direction of the ball at a cut with the cue ball very
     * near (SNKR-146); nothing on other shots without a cushion (eyeError)
     */
    eyeSigma: number;
    /** The error of the power (standard deviation, a part of the power) */
    powerSigma: number;
    /** The error of the spin (standard deviation, in the units of the spin −1 … 1) */
    spinSigma: number;
    /**
     * How much an awkward bridge spoils the aim and the spin (SNKR-127): the errors × (1 + bridge) with the cue ball
     * frozen to the cushion behind it or a ball right behind it (bridgeTrouble). First guess, not measured
     */
    bridge: number;
    /**
     * How often a shot is clearly spoiled, as people now and then do (SNKR-77): the direction off by 6 – 12 of the
     * everyday errors, the power by 15 – 35 %
     */
    blunderRate: number;
    /**
     * How readily the player tries the shot before playing it (SNKR-76): the tries are rehearse × difficulty² (plus a
     * chance of one more), so the amateur tries more and often, the pro only before a hard shot
     */
    rehearse: number;
    /**
     * How many shots the player may simulate before one shot (SNKR-65, decided by the user: the budget and the error
     * of the hand together); 0: the player plays from experience only (the master, SNKR-80)
     */
    simulations: number;
    /** How many balls ahead the player should plan (a hint for Claude) */
    planDepth: number;
}

/**
 * Tuned on 10-ball (SNKR-44): clean pots from random places of the cue ball aimed at the ghost ball, the physics and
 * the rules of the game. Potted easy / medium / hard (cut < 20° and short / between / cut > 40° or long), 400 shots:
 * amateur 60 / 36 / 31 %, club 89 / 60 / 52 %, pro 100 / 73 / 70 %; the aim alone (efren) 100 / 85 / 86 %.
 * The pots are very sensitive to the aim: 0.03° already takes a tenth of them. A clear miss now and then: the
 * amateur one shot in 10, the club player in 25, the pro in 100 (asked by the user: "maybe even 100").
 *
 * The amateur pots fairly well but controls the cue ball badly (SNKR-81): the power and the spin are off much more
 * than the aim. Measured on 600 pots through the mouth of the pocket with position spin, with the clear misses
 * (headless, 23.12): potted easy / all, the cue ball over 4 diameters off its place (median): amateur 78 / 50 %,
 * 91 % (13.6); club 87 / 57 %, 81 % (10.7); pro 89 / 78 %, 69 % (7.8); master 92 / 82 %, 58 % (5.9); the aim alone
 * (efren) 93 / 85 %. The amateur before (0.18°, 25 %, 0.45) potted 77 / 42 %.
 *
 * A hard shot spoils the aim of a weak player much more than of a good one (the user's numbers: amateur 5, pro 0.3).
 * Measured on 200 tables, straight pots an exact hand makes, at 15 / 50 / 100 % of the power: before (1 for all) amateur
 * 49 / 58 / 55 %, club 78 / 68 / 64 %, pro 96 / 93 / 89 %; amateur 0.08° × 5: 48 / 47 / 40 %, 0.1° × 5: 43 / 44 / 38 %,
 * club 0.08° × 2: 79 / 65 / 60 %, pro 0.03° × 0.3: 96 / 94 / 95 %.
 *
 * The simulations a shot (SNKR-65): amateur 1, club 10, pro 100, Efren 1000 — the user's example. The master (SNKR-80)
 * simulates nothing: he knows from experience how the balls run, with the hand surer than the pro's.
 */
export const CLAUDE_LEVELS: Record<ClaudeLevelId, ClaudeLevel> = {
    amateur: { id: 'amateur', aimSigma: 0.09, aimPerPower: 5, eyeSigma: 2, powerSigma: 0.35, spinSigma: 0.6, bridge: 2.5, blunderRate: 1 / 10, rehearse: 3.5, simulations: 1, planDepth: 1 },
    club: { id: 'club', aimSigma: 0.08, aimPerPower: 2, eyeSigma: 1, powerSigma: 0.06, spinSigma: 0.12, bridge: 1.2, blunderRate: 1 / 25, rehearse: 2, simulations: 10, planDepth: 3 },
    pro: { id: 'pro', aimSigma: 0.03, aimPerPower: 0.3, eyeSigma: 0.75, powerSigma: 0.03, spinSigma: 0.05, bridge: 0.3, blunderRate: 1 / 100, rehearse: 1.2, simulations: 100, planDepth: 4 },
    master: { id: 'master', aimSigma: 0.015, aimPerPower: 0.2, eyeSigma: 0.4, powerSigma: 0.02, spinSigma: 0.03, bridge: 0.1, blunderRate: 1 / 200, rehearse: 0.9, simulations: 0, planDepth: 4 },
    // "Efren Reyes?? c'mon he's just a kid lol!"
    efren: { id: 'efren', aimSigma: 0, aimPerPower: 0, eyeSigma: 0, powerSigma: 0, spinSigma: 0, bridge: 0, blunderRate: 0, rehearse: 0.6, simulations: 1000, planDepth: 5 },
};

export const CLAUDE_LEVEL_IDS = Object.keys(CLAUDE_LEVELS) as ClaudeLevelId[];

export function isClaudeLevelId(value: unknown): value is ClaudeLevelId {
    return typeof value === 'string' && value in CLAUDE_LEVELS;
}

/**
 * The shot as the player of the level plays it: the direction turned around the cue ball, the power and the spin a
 * little off. The direction errs more on a strong shot and with side spin, as with people; the direction and the spin
 * more with an awkward bridge.
 *
 * @param random numbers 0 … 1 (seeded in the tests)
 * @param awkward how awkward the bridge is, 0 … 1 (bridgeTrouble)
 */
export function executeShot(level: ClaudeLevel, cueBall: XY, shot: PlayedShot, random: () => number, awkward = 0): PlayedShot {
    if (!level.aimSigma && !level.powerSigma && !level.spinSigma && !level.blunderRate) {
        return { aimAt: { ...shot.aimAt }, power: shot.power, spin: { ...shot.spin } };
    }
    const side = Math.abs(shot.spin.side);
    const raised = 1 + level.bridge * awkward;
    const aimSigma = level.aimSigma * (1 + level.aimPerPower * shot.power / 100) * (1 + side) * raised;
    const spinSigma = level.spinSigma * raised;
    // the dice are always thrown, so that the same seed gives the same errors whatever the rate
    const blunder = random() < level.blunderRate;
    const sign = random() < 0.5 ? -1 : 1;
    const size = random();
    const missed = blunder ? sign * (6 + 6 * size) * aimSigma : 0;
    const angle = (gaussian(random) * aimSigma + missed) * Math.PI / 180;
    const dx = shot.aimAt.x - cueBall.x;
    const dy = shot.aimAt.y - cueBall.y;
    const aimAt = {
        x: cueBall.x + dx * Math.cos(angle) - dy * Math.sin(angle),
        y: cueBall.y + dx * Math.sin(angle) + dy * Math.cos(angle),
    };
    const powerMissed = blunder ? sign * (0.15 + 0.2 * size) : 0;
    const power = Math.min(100, Math.max(0.5, shot.power * (1 + gaussian(random) * level.powerSigma + powerMissed)));
    let forward = shot.spin.forward + gaussian(random) * spinSigma;
    let sideSpin = shot.spin.side + gaussian(random) * spinSigma;
    const length = Math.hypot(forward, sideSpin);
    if (length > 1) {
        forward /= length;
        sideSpin /= length;
    }
    return { aimAt, power, spin: { forward, side: sideSpin } };
}

/**
 * How many times the player of the level tries the cue in another place before a shot of the difficulty (0 – 1):
 * rehearse × difficulty², the fraction a chance of one more.
 */
export function rehearsals(level: ClaudeLevel, difficulty: number, random: () => number): number {
    return Math.floor(level.rehearse * Math.min(1, Math.max(0, difficulty)) ** 2 + random());
}

/**
 * A normal number (mean 0, deviation 1), Box–Muller.
 */
export function gaussian(random: () => number): number {
    const u = 1 - random();
    const v = random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/**
 * Numbers 0 … 1 from the seed (mulberry32): the same seed gives the same errors.
 */
export function seededRandom(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6D2B79F5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
