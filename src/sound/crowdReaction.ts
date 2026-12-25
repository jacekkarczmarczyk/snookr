import type { ShotJudgment } from '../rules';

/**
 * The crowd during a shot, as the balls still roll (SNKR-105): the applause once the shot scores, the groan once it
 * is a foul, each at most once a shot; a foul after the applause (the cue ball in-off later) groans too, a pot after
 * the groan gets no applause. A pot missed by a fraction groans, a good safety and a legal
 * way out of a snooker are applauded (SNKR-120, crowdMoments), when the crowd has not reacted to the shot yet.
 */
export class CrowdReaction {
    private applauded = false;
    private groaned = false;
    /** Applauded for the way out of a snooker: a pot after it is applauded too (a kick) */
    private escaped = false;

    /** A new shot */
    reset(): void {
        this.applauded = false;
        this.groaned = false;
        this.escaped = false;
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

    /** A pot missed by a fraction, a good safety, a way out of a snooker: nothing when the crowd has reacted already */
    moment(kind: 'nearMiss' | 'goodSafety' | 'snookerEscape'): 'applause' | 'groan' | null {
        if (this.applauded || this.groaned || this.escaped) {
            return null;
        }
        if (kind === 'snookerEscape') {
            this.escaped = true;
            return 'applause';
        }
        return this.react(kind === 'nearMiss' ? 'foul' : 'scoring');
    }
}
