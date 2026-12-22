export type BallColor = 'red' | 'yellow' | 'green' | 'brown' | 'blue' | 'pink' | 'black';
/** 'pool': an object ball of pool, told apart by its number */
export type BallType = 'white' | BallColor | 'pool' | 'cushion';

/**
 * A point on the table (table units).
 */
export interface Position {
    getX(): number;
    getY(): number;
}

/**
 * What the rules need to know about a ball; the balls of the game provide it.
 */
export interface Ball {
    getBallType(): BallType;
    /** Number of a pool ball (0 the cue ball, 1-15); null for snooker balls */
    getBallNumber(): number | null;
    getBallRadius(): number;
    getPosition(): Position;
    isPotted(): boolean;
}

/**
 * Any list of balls the game has (an array, a set of the game).
 */
export interface BallCollection<B extends Ball = Ball> {
    map<T>(callback: (ball: B, index: number) => T): T[];
}
