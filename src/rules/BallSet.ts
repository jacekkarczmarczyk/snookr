import type { Ball, BallCollection, BallType } from './ball';

/**
 * A set of balls (each ball once), with the queries the rules use.
 */
export class BallSet<B extends Ball = Ball> {
    private readonly balls: B[] = [];

    constructor(balls: readonly B[] = []) {
        this.add(balls);
    }

    /**
     * The balls of any list of the game.
     */
    static from<B extends Ball>(balls: BallCollection<B>): BallSet<B> {
        return new BallSet(balls.map(ball => ball));
    }

    count(): number {
        return this.balls.length;
    }

    add(balls: B | BallSet<B> | readonly B[]): this {
        const newBalls = balls instanceof BallSet ? balls.balls : Array.isArray(balls) ? balls as readonly B[] : [balls as B];
        newBalls.forEach(ball => {
            if (!this.balls.includes(ball)) {
                this.balls.push(ball);
            }
        });
        return this;
    }

    filter(callback: (ball: B, index: number) => boolean): BallSet<B> {
        return new BallSet(this.balls.filter(callback));
    }

    not(ballToRemove: B | BallType): BallSet<B> {
        return typeof ballToRemove === 'string'
            ? this.filter(ball => ball.getBallType() !== ballToRemove)
            : this.filter(ball => ball !== ballToRemove);
    }

    only(ballToLeave: B | BallType): BallSet<B> {
        return typeof ballToLeave === 'string'
            ? this.filter(ball => ball.getBallType() === ballToLeave)
            : this.filter(ball => ball === ballToLeave);
    }

    first(ballType: BallType | null = null): B | undefined {
        return ballType ? this.only(ballType).first() : this.balls[0];
    }

    reduce<T>(callback: (carry: T, ball: B, index: number) => T, initial: T): T {
        return this.balls.reduce(callback, initial);
    }

    forEach(callback: (ball: B, index: number) => void): this {
        this.balls.forEach(callback);
        return this;
    }

    map<T>(callback: (ball: B, index: number) => T): T[] {
        return this.balls.map(callback);
    }

    unpotted(): BallSet<B> {
        return this.filter(ball => !ball.isPotted());
    }

    toArray(): B[] {
        return [...this.balls];
    }
}
