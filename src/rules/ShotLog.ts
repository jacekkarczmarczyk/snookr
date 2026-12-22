import type { Ball, BallCollection, Position } from './ball';

/**
 * One physics event of a shot, in the order they happened.
 *
 * - balls: two balls hit each other (positions at the moment of contact)
 * - cushion: a ball hit the cushion; element is the index of the boundary element of the table (straight cushions
 *   and the curved pocket jaws)
 * - pot: a ball went into the pocket with the index
 */
export type ShotEvent<B extends Ball = Ball> =
    | { type: 'balls'; ball1: B; ball2: B; position1: Position; position2: Position }
    | { type: 'cushion'; ball: B; element: number; position: Position }
    | { type: 'pot'; ball: B; pot: number };

/**
 * How far a ball got during the shot: the extreme coordinates of its centre.
 */
export interface BallReach {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
}

/**
 * The events of a whole shot, plus the reach of every ball; what the rules of pool need beyond the first ball hit
 * and the balls potted (rail after contact, balls driven to a rail on the break, the pocket of a ball, the cushions
 * of a bank, balls crossing a line).
 */
export class ShotLog<B extends Ball = Ball> {
    private readonly events: ShotEvent<B>[] = [];
    private readonly reach = new Map<B, BallReach>();
    private readonly start = new Map<B, Position>();

    add(events: readonly ShotEvent<B>[]): void {
        this.events.push(...events);
    }

    /**
     * Notes the current positions of the balls (call before the shot and after every physics frame).
     */
    track(balls: BallCollection<B>): void {
        balls.map(ball => {
            const x = ball.getPosition().getX();
            const y = ball.getPosition().getY();
            const reach = this.reach.get(ball);
            if (!reach) {
                this.reach.set(ball, { minX: x, maxX: x, minY: y, maxY: y });
                this.start.set(ball, ball.getPosition());
                return;
            }
            reach.minX = Math.min(reach.minX, x);
            reach.maxX = Math.max(reach.maxX, x);
            reach.minY = Math.min(reach.minY, y);
            reach.maxY = Math.max(reach.maxY, y);
        });
    }

    getEvents(): readonly ShotEvent<B>[] {
        return this.events;
    }

    getReach(ball: B): BallReach | null {
        return this.reach.get(ball) ?? null;
    }

    /**
     * Where the ball stood when the shot began (the first track).
     */
    getStart(ball: B): Position | null {
        return this.start.get(ball) ?? null;
    }

    /**
     * The first contact of the cue ball with another ball, with the object ball and where the cue ball was.
     */
    getFirstContact(): { ball: B; cueBallPosition: Position; index: number } | null {
        for (let index = 0; index < this.events.length; index++) {
            const event = this.events[index];
            if (event.type !== 'balls') {
                continue;
            }
            if (event.ball1.getBallType() === 'white') {
                return { ball: event.ball2, cueBallPosition: event.position1, index };
            }
            if (event.ball2.getBallType() === 'white') {
                return { ball: event.ball1, cueBallPosition: event.position2, index };
            }
        }
        return null;
    }

    /**
     * Cushion hits after the first contact of the cue ball (any ball, the cue ball too).
     */
    getCushionsAfterContact(): Extract<ShotEvent<B>, { type: 'cushion' }>[] {
        const contact = this.getFirstContact();
        if (!contact) {
            return [];
        }
        return this.events.slice(contact.index + 1).flatMap(event => event.type === 'cushion' ? [event] : []);
    }

    /**
     * Some ball hit a cushion after the cue ball hit the first ball.
     */
    isRailAfterContact(): boolean {
        return this.getCushionsAfterContact().length > 0;
    }

    /**
     * Object balls that hit a cushion during the shot, each once, in the order of their first hit.
     */
    getObjectBallsToCushion(): B[] {
        const balls: B[] = [];
        this.events.forEach(event => {
            if (event.type === 'cushion' && event.ball.getBallType() !== 'white' && !balls.includes(event.ball)) {
                balls.push(event.ball);
            }
        });
        return balls;
    }

    /**
     * The cushions a ball hit, in order (element indexes).
     */
    getCushionsOf(ball: B): number[] {
        return this.events.flatMap(event => event.type === 'cushion' && event.ball === ball ? [event.element] : []);
    }

    /**
     * Balls the given ball touched, in order (a ball may repeat).
     */
    getContactsOf(ball: B): B[] {
        const contacts: B[] = [];
        this.events.forEach(event => {
            if (event.type !== 'balls') {
                return;
            }
            if (event.ball1 === ball) {
                contacts.push(event.ball2);
            } else if (event.ball2 === ball) {
                contacts.push(event.ball1);
            }
        });
        return contacts;
    }

    /**
     * The pocket a ball went into, or null.
     */
    getPocketOf(ball: B): number | null {
        return this.events.flatMap(event => event.type === 'pot' && event.ball === ball ? [event.pot] : [])[0] ?? null;
    }

    /**
     * Balls potted, in order.
     */
    getPotted(): B[] {
        return this.events.flatMap(event => event.type === 'pot' ? [event.ball] : []);
    }
}
