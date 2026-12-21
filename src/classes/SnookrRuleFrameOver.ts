import type { SnookrBall } from './SnookrBall';
import type { SnookrBallSet } from './SnookrBallSet';
import { SnookrRule } from './SnookrRule';
import type { SnookrShotData } from './SnookrShotData';

export class SnookrRuleFrameOver extends SnookrRule {
    protected readonly ruleName = 'SnookrRuleFrameOver';

    getFollowingRule(_shotData: SnookrShotData, _ballsLeft: SnookrBallSet): SnookrRule {
        throw new Error('Cannot get next rules after frame over');
    }

    forPlayer(player: number): SnookrRule {
        return new SnookrRuleFrameOver(player);
    }

    isBallOn(_ball: SnookrBall): boolean {
        return true;
    }

    getBallOnFoulValue(): number {
        return 0;
    }

    isFoulPot(_ball: SnookrBall, _shotData: SnookrShotData): boolean {
        return false;
    }

    getBallsToUnpot(_shotData: SnookrShotData): SnookrBallSet {
        throw new Error('Cannot unpot balls after frame over');
    }

    getPointsArray(_shotData: SnookrShotData): number[] {
        return [];
    }
}
