import type { ShotJudgment } from '../rules';

/**
 * The crowd during a shot, as the balls still roll (SNKR-105): the applause once the shot scores, the groan once it
 * is a foul, each at most once a shot; a foul after the applause (the cue ball in-off later) groans too, a pot after
 * the groan gets no applause.
 */
export class CrowdReaction {
    private applauded = false;
    private groaned = false;

    /** A new shot */
    reset(): void {
        this.applauded = false;
        this.groaned = false;
    }

    /** What the crowd does now that the judgment of the shot may have changed (a ball potted, the first ball hit) */
    react(judgment: ShotJudgment): 'applause' | 'groan' | null {
        if (judgment === 'foul' && !this.groaned) {
            this.groaned = true;
            return 'groan';
        }
        if (judgment === 'scoring' && !this.applauded && !this.groaned) {
            this.applauded = true;
            return 'applause';
        }
        return null;
    }
}
