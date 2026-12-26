import { thoughtTime } from '../drawing/thoughtPainter';
import { Point } from '../math/Point';
import type { Thinking } from '../match/displaySettings';
import type { GameState } from '../match/gameState';
import { ghostOf, thoughtWays } from '../shots/thoughtWays';
import type { ThoughtWays } from '../shots/thoughtWays';
import type { Game } from '../table/Game';
import type { ThoughtOnTable } from '../table/GameRenderer';
import type { CueThought, CueThoughtsHost } from './CueThoughts';

/** What the thoughts need of the table they are shown on */
export interface ThoughtsTable {
    findGame(): Game | null;
    getGameState(): GameState;
    showAim(target: Point | null, pull?: number, ghost?: Point | null, thought?: ThoughtOnTable): void;
}

/**
 * The cue at the shots Claude thinks about, and where the balls would go in them (SNKR-164): in a match and in the training
 *
 * @param look how it is shown now (the settings)
 */
export function shownThoughts(host: ThoughtsTable, look: () => Thinking): Pick<CueThoughtsHost, 'show' | 'lasts' | 'hide' | 'random'> {
    const known = new WeakMap<CueThought, ThoughtWays>();
    /** Where the balls would go, by the physics of the game */
    const waysOf = (thought: CueThought): ThoughtWays => {
        const ways = known.get(thought) ?? thoughtWays(host.findGame()!, thought);
        known.set(thought, ways);
        return ways;
    };
    return {
        show: (thought, pull, since) => {
            const { aimAt, spin, cueBallAt } = thought;
            const thinking = look();
            host.getGameState().spinPower.setPower(spin?.forward ?? 0, spin?.side ?? 0);
            const shown = since === null || thinking === 'off' ? undefined : { ...waysOf(thought), look: thinking, since };
            // the ghost would jump over the balls and the cushions the cue swings past; the one that rolls is enough
            const ghost = since === null || thinking === 'ghosts' ? null : ghostOf(host.findGame()!, aimAt, cueBallAt);
            host.showAim(Point.create(aimAt.x, aimAt.y), pull, ghost, shown);
        },
        lasts: thought => {
            const thinking = look();
            return thinking === 'off' ? 0 : thoughtTime(thinking, waysOf(thought).rolls);
        },
        hide: () => host.showAim(null),
        // not the dice of the errors: the same seed keeps giving the same shots
        random: Math.random,
    };
}
