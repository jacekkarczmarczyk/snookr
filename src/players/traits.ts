import { CLAUDE_LEVEL_IDS, CLAUDE_LEVELS } from './levels';
import type { ClaudeLevel, ClaudeLevelId } from './levels';

/**
 * What a player of Claude is like, each 0 – 100 by itself (SNKR-107, SNKR-142); the levels are sets of them.
 */
export interface ClaudeTraits {
    /** The direction of the cue: whether the ball goes where it was aimed */
    accuracy: number;
    /** The power and the spin: whether the cue ball stops where it should; how much a hard shot or an awkward bridge spoils the aim */
    touch: number;
    /** The angles off the cushions (banks, kicks) */
    eye: number;
    /** How far the player plans and what it sees: only limits Claude, never makes it think better */
    head: number;
    /** 0: a safety whenever it can, 100: goes for every pot */
    courage: number;
}

export const CLAUDE_TRAITS = ['accuracy', 'touch', 'eye', 'head', 'courage'] as const satisfies readonly (keyof ClaudeTraits)[];

/** The levels as sets of the traits */
export const LEVEL_TRAITS: Record<ClaudeLevelId, ClaudeTraits> = {
    amateur: { accuracy: 45, touch: 15, eye: 25, head: 20, courage: 65 },
    club: { accuracy: 50, touch: 55, eye: 50, head: 50, courage: 55 },
    pro: { accuracy: 80, touch: 75, eye: 80, head: 80, courage: 50 },
    master: { accuracy: 90, touch: 85, eye: 90, head: 90, courage: 45 },
    efren: { accuracy: 100, touch: 100, eye: 100, head: 100, courage: 60 },
};

/** The errors of a player of the trait 0: clearly worse than the amateur */
const WORST = { aimSigma: 0.6, aimPerPower: 6, blunderRate: 0.2, powerSigma: 0.5, spinSigma: 0.8, bridge: 3, eyeSigma: 6 };

/** The error for the value of the trait: straight between the levels, so that each level has exactly its own */
function errorAt(trait: 'accuracy' | 'touch' | 'eye', error: keyof typeof WORST, value: number): number {
    let from = { at: 0, error: WORST[error] };
    for (const id of CLAUDE_LEVEL_IDS) {
        const to = { at: LEVEL_TRAITS[id][trait], error: CLAUDE_LEVELS[id][error] };
        if (value === to.at) {
            return to.error;
        }
        if (value < to.at) {
            return from.error + (to.error - from.error) * (value - from.at) / (to.at - from.at);
        }
        from = to;
    }
    return from.error;
}

/** The level with the nearest head: how far ahead the player plans and which shots it sees */
export function headLevel(head: number): ClaudeLevelId {
    const distance = (id: ClaudeLevelId): number => Math.abs(LEVEL_TRAITS[id].head - head);
    return CLAUDE_LEVEL_IDS.reduce((best, id) => distance(id) < distance(best) ? id : best);
}

/**
 * The player of the level, or of its own traits (the level is then only what it was made from).
 */
export function claudePlayer(id: ClaudeLevelId, traits: ClaudeTraits | null = null): ClaudeLevel {
    if (!traits) {
        return CLAUDE_LEVELS[id];
    }
    const { rehearse, simulations, planDepth } = CLAUDE_LEVELS[headLevel(traits.head)];
    return {
        id,
        aimSigma: errorAt('accuracy', 'aimSigma', traits.accuracy),
        aimPerPower: errorAt('touch', 'aimPerPower', traits.touch),
        blunderRate: errorAt('accuracy', 'blunderRate', traits.accuracy),
        powerSigma: errorAt('touch', 'powerSigma', traits.touch),
        spinSigma: errorAt('touch', 'spinSigma', traits.touch),
        bridge: errorAt('touch', 'bridge', traits.touch),
        eyeSigma: errorAt('eye', 'eyeSigma', traits.eye),
        rehearse,
        simulations,
        planDepth,
    };
}

/** The traits as in the address: 45-15-25-20-65, in the order of CLAUDE_TRAITS */
export function traitsParam(traits: ClaudeTraits): string {
    return CLAUDE_TRAITS.map(trait => traits[trait]).join('-');
}

export function parseTraits(value: string | undefined): ClaudeTraits | null {
    if (!value || !/^\d{1,3}(-\d{1,3}){4}$/.test(value)) {
        return null;
    }
    const [accuracy, touch, eye, head, courage] = value.split('-').map(Number);
    return [accuracy, touch, eye, head, courage].every(each => each <= 100) ? { accuracy, touch, eye, head, courage } : null;
}
