import type { Ball } from '../ball';
import type { BallSet } from '../BallSet';
import type { Shot } from '../Shot';
import { Rule } from './Rule';

export class RuleFrameOver extends Rule {
    protected readonly ruleName = 'RuleFrameOver';

    getFollowingRule(_shotData: Shot, _ballsLeft: BallSet): Rule {
        throw new Error('Cannot get next rules after frame over');
    }

    forPlayer(player: number): Rule {
        return new RuleFrameOver(player);
    }

    isBallOn(_ball: Ball): boolean {
        return true;
    }

    getBallOnFoulValue(): number {
        return 0;
    }

    isFoulPot(_ball: Ball, _shotData: Shot): boolean {
        return false;
    }

    getBallsToUnpot(_shotData: Shot): BallSet {
        throw new Error('Cannot unpot balls after frame over');
    }

    getPointsArray(_shotData: Shot): number[] {
        return [];
    }
}
