import { Point } from './Point';
import { ResourceLoader } from './ResourceLoader';
import type { ResourceNameResolver } from './ResourceNameResolver';
import { ResourceStaticResolver } from './ResourceStaticResolver';
import { SnookrBall } from './SnookrBall';
import type { BallType } from './SnookrBall';
import { SnookrBallSet } from './SnookrBallSet';
import { SnookrGame } from './SnookrGame';
import type { PhysicsSettings } from './SnookrPhysics';
import { SnookrTableBoundaryPoint } from './SnookrTableBoundaryPoint';
import { SnookrTablePot } from './SnookrTablePot';

interface JsonPoint {
    x: number;
    y: number;
}

export interface SnookrGameConfig {
    resources: Record<string, string>;
    physicsSettings: Partial<PhysicsSettings>;
    ballRandomness: number;
    tableSize: { width: number; length: number };
    kitchen: { center: JsonPoint; radius: number };
    tableBoundaryPoints: { position: JsonPoint; d: number }[];
    tablePots: { center: JsonPoint; radius: number }[];
    balls: { type: BallType; radius: number; position: JsonPoint }[];
}

/**
 * Replaces the reds with a triangle of the given number of reds (a triangular number: 15, 10, 6, ...) with the apex
 * where the apex red was, the rows going away from the baulk, the balls almost touching (like in the configurations).
 */
export function withReds(balls: SnookrGameConfig['balls'], reds: number): SnookrGameConfig['balls'] {
    const redBalls = balls.filter(ball => ball.type === 'red');
    if (!redBalls.length) {
        return balls;
    }

    const rows = (Math.sqrt(8 * reds + 1) - 1) / 2;
    if (!Number.isInteger(rows) || rows < 1) {
        throw new Error(`Cannot rack ${reds} reds in a triangle`);
    }

    const apex = redBalls.reduce((carry, ball) => ball.position.y > carry.position.y ? ball : carry);
    const spacing = apex.radius * 2 * 1.003;
    const rowStep = spacing * Math.sqrt(3) / 2;
    const rack: SnookrGameConfig['balls'] = [];
    for (let row = 0; row < rows; row++) {
        for (let index = 0; index <= row; index++) {
            rack.push({
                type: 'red',
                radius: apex.radius,
                position: {
                    x: apex.position.x + (index - row / 2) * spacing,
                    y: apex.position.y - row * rowStep,
                },
            });
        }
    }

    return [...balls.filter(ball => ball.type !== 'red'), ...rack];
}

export class SnookrGameLoader {
    constructor(private readonly _nameResolver: ResourceNameResolver) {
    }

    /**
     * @param reds number of reds in the triangle; when omitted the game keeps the reds of its configuration
     */
    async load(gameName: string, reds?: number): Promise<SnookrGame> {
        const response = await fetch(this._nameResolver.resolveResourceName(gameName)!);
        const json = await response.json() as SnookrGameConfig;
        if (reds !== undefined) {
            json.balls = withReds(json.balls, reds);
        }
        const game = new SnookrGame();

        game.setPhysicsSettings(json.physicsSettings);
        game.setBallRandomness(json.ballRandomness);
        game.setTableSize(json.tableSize.width, json.tableSize.length);
        game.setDCenter(Point.create(json.kitchen.center.x, json.kitchen.center.y));
        game.setDRadius(json.kitchen.radius);
        game.setTableBoundaryPoints(json.tableBoundaryPoints.map(point => new SnookrTableBoundaryPoint(point.position.x, point.position.y, point.d)));
        game.setTablePots(json.tablePots.map(pot => new SnookrTablePot(pot.center.x, pot.center.y, pot.radius)));
        game.setBallSet(new SnookrBallSet(json.balls.map(ball => new SnookrBall(ball.radius, ball.type, Point.create(ball.position.x, ball.position.y)))));

        Object.keys(json.resources).forEach(function (resourceName) {
            if (!json.resources[resourceName]) {
                delete json.resources[resourceName];
            }
        });
        const resourceLoader = new ResourceLoader(new ResourceStaticResolver(json.resources));
        game.setResourceLoader(resourceLoader);

        await resourceLoader.loadResources(Object.keys(json.resources));
        return game;
    }
}
