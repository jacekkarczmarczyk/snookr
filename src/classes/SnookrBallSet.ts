import { SnookrBall } from './SnookrBall';
import type { BallType } from './SnookrBall';
import type { Point } from './Point';

export class SnookrBallSet {
    private balls: SnookrBall[];

    constructor(balls: SnookrBall[] = []) {
        this.balls = balls.filter(ball => ball instanceof SnookrBall);
    }

    resetBallSet(): this {
        this.forEach(ball => ball.resetBall());
        return this;
    }

    import(ballSet: SnookrBallSet): this {
        this.balls = ballSet.balls.slice(0);
        return this;
    }

    /**
     * Puts the balls in the order given (the indexes of the balls now, each once): a recorded game set up again
     * (SNKR-61).
     */
    reorder(order: readonly number[]): this {
        if (order.length !== this.balls.length || new Set(order).size !== order.length || order.some(index => !this.balls[index])) {
            throw new Error('the order must name every ball once');
        }
        this.balls.splice(0, this.balls.length, ...order.map(index => this.balls[index]));
        return this;
    }

    count(): number {
        return this.balls.length;
    }

    add(ballSet: SnookrBall | SnookrBallSet | SnookrBall[]): this {
        const newBalls = ballSet instanceof SnookrBall ? [ballSet] : ballSet;

        const balls = this.balls;
        newBalls.forEach(function (newBall) {
            if (!balls.includes(newBall)) {
                balls.push(newBall);
            }
        });

        return this;
    }

    filter(callback: (ball: SnookrBall, index: number) => boolean): SnookrBallSet {
        return new SnookrBallSet(this.balls.filter(callback));
    }

    not(ballToRemove: SnookrBall | BallType): SnookrBallSet {
        if (ballToRemove instanceof SnookrBall) {
            return this.filter(ball => ball !== ballToRemove);
        } else {
            return this.filter(ball => ball.getBallType() !== ballToRemove);
        }
    }

    only(ballToLeave: SnookrBall | BallType): SnookrBallSet {
        if (ballToLeave instanceof SnookrBall) {
            return this.filter(ball => ball === ballToLeave);
        } else {
            return this.filter(ball => ball.getBallType() === ballToLeave);
        }
    }

    first(ballType: BallType | null = null): SnookrBall | undefined {
        return ballType ? this.only(ballType).first() : this.balls[0];
    }

    reduce<T>(callback: (carry: T, ball: SnookrBall, index: number) => T, initial: T): T {
        return this.balls.reduce(callback, initial);
    }

    forEach(callback: (ball: SnookrBall, index: number) => void): this {
        this.balls.forEach(callback);
        return this;
    }

    map<T>(callback: (ball: SnookrBall, index: number) => T): T[] {
        return this.balls.map(callback);
    }

    unpotted(): SnookrBallSet {
        return this.filter(ball => !ball.isPotted());
    }

    allStopped(): boolean {
        // a ball standing for a moment with a slip left (spin) still moves on
        return !this.reduce<boolean>((ballsMoving, ball) => ballsMoving || !!ball.getSpeed().getX() || !!ball.getSpeed().getY() || !!ball.getForwardSpin().getX() || !!ball.getForwardSpin().getY(), false);
    }

    isPositionFree(position: Point, ball: SnookrBall): boolean {
        let free = true;

        this.forEach(function (ballOnTable) {
            if (ballOnTable.isPotted() || ball === ballOnTable) {
                return;
            }
            if (ballOnTable.getPosition().getDistance(position) < ballOnTable.getBallRadius() + ball.getBallRadius()) {
                free = false;
            }
        });

        return free;
    }
}
