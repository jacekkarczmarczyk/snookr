import type { SnookrBallSet } from './SnookrBallSet';
import { SnookrRule } from './SnookrRule';
import type { SnookrShotData } from './SnookrShotData';

export class SnookrRuleFrameOver extends SnookrRule {
    protected readonly ruleName = 'SnookrRuleFrameOver';

    getNextRules(_shotData: SnookrShotData, _ballsLeft: SnookrBallSet): SnookrRule[] {
        throw new Error('Cannot get next rules after frame over');
    }

    getBallsToUnpot(_shotData: SnookrShotData): SnookrBallSet {
        throw new Error('Cannot unpot balls after frame over');
    }

    getPointsArray(_shotData: SnookrShotData): number[] {
        return [];
    }
}
