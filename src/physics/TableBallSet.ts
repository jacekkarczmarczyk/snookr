import { TableBall } from './TableBall';
import type { BallType } from './TableBall';
import type { Point } from '../math/Point';

export class TableBallSet {
    private balls: TableBall[];

    constructor(balls: TableBall[] = []) {
        this.balls = balls.filter(ball => ball instanceof TableBall);
    }

    resetBallSet(): this {
        this.forEach(ball => ball.resetBall());
        return this;
    }

    import(ballSet: TableBallSet): this {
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

    add(ballSet: TableBall | TableBallSet | TableBall[]): this {
        const newBalls = ballSet instanceof TableBall ? [ballSet] : ballSet;

        const balls = this.balls;
        newBalls.forEach(function (newBall) {
            if (!balls.includes(newBall)) {
                balls.push(newBall);
            }
        });

        return this;
    }

    filter(callback: (ball: TableBall, index: number) => boolean): TableBallSet {
        return new TableBallSet(this.balls.filter(callback));
    }

    not(ballToRemove: TableBall | BallType): TableBallSet {
        if (ballToRemove instanceof TableBall) {
            return this.filter(ball => ball !== ballToRemove);
        } else {
            return this.filter(ball => ball.getBallType() !== ballToRemove);
        }
    }

    only(ballToLeave: TableBall | BallType): TableBallSet {
        if (ballToLeave instanceof TableBall) {
            return this.filter(ball => ball === ballToLeave);
        } else {
            return this.filter(ball => ball.getBallType() === ballToLeave);
        }
    }

    first(ballType: BallType | null = null): TableBall | undefined {
        return ballType ? this.only(ballType).first() : this.balls[0];
    }

    reduce<T>(callback: (carry: T, ball: TableBall, index: number) => T, initial: T): T {
        return this.balls.reduce(callback, initial);
    }

    forEach(callback: (ball: TableBall, index: number) => void): this {
        this.balls.forEach(callback);
        return this;
    }

    map<T>(callback: (ball: TableBall, index: number) => T): T[] {
        return this.balls.map(callback);
    }

    unpotted(): TableBallSet {
        return this.filter(ball => !ball.isPotted());
    }

    allStopped(): boolean {
        return this.balls.every(ball => ball.isStopped());
    }

    isPositionFree(position: Point, ball: TableBall): boolean {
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
