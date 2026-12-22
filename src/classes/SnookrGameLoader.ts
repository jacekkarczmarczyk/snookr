import { Point } from './Point';
import { ResourceLoader } from './ResourceLoader';
import type { ResourceNameResolver } from './ResourceNameResolver';
import { ResourceStaticResolver } from './ResourceStaticResolver';
import { SnookrBall } from './SnookrBall';
import type { BallType } from './SnookrBall';
import { SnookrBallSet } from './SnookrBallSet';
import { SnookrGame } from './SnookrGame';
import { createRuleset } from './snookrRulesets';
import type { PhysicsSettings } from './SnookrPhysics';
import { SnookrTableBoundaryPoint } from './SnookrTableBoundaryPoint';
import { SnookrTablePot } from './SnookrTablePot';
import { withTable } from './snookrTableSize';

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
    /** Rules of the game (see snookrRulesets.ts), snooker when omitted */
    rules?: string;
}

/**
 * Replaces the reds with a triangle of the given number of reds (a triangular number: 15, 10, 6, ...) with the apex
 * touching the pink (where the apex red was; on tables of other sizes the pink moves), the rows going away from the baulk, the balls almost touching (like in the configurations).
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
    const pink = balls.find(ball => ball.type === 'pink');
    const apexY = pink ? pink.position.y - spacing : apex.position.y;
    const rowStep = spacing * Math.sqrt(3) / 2;
    const rack: SnookrGameConfig['balls'] = [];
    for (let row = 0; row < rows; row++) {
        for (let index = 0; index <= row; index++) {
            rack.push({
                type: 'red',
                radius: apex.radius,
                position: {
                    x: apex.position.x + (index - row / 2) * spacing,
                    y: apexY - row * rowStep,
                },
            });
        }
    }

    // big balls: the rack can reach the black; the gap between them is then made up by moving the black towards the
    // cushion and the pink with the reds the other way
    const black = balls.find(ball => ball.type === 'black');
    let shortfall = 0;
    if (black) {
        const limit = rack.reduce((carry, red) => {
            const minDistance = (black.radius + red.radius) * 1.003 + BLACK_REDS_GAP * black.radius;
            const dx = Math.abs(black.position.x - red.position.x);
            return dx < minDistance ? Math.min(carry, red.position.y - Math.sqrt(minDistance ** 2 - dx ** 2)) : carry;
        }, black.position.y);
        shortfall = black.position.y - limit;
    }

    const move = (ball: SnookrGameConfig['balls'][number], dy: number): SnookrGameConfig['balls'][number] =>
        dy ? { ...ball, position: { ...ball.position, y: ball.position.y + dy } } : ball;

    return [
        ...balls.filter(ball => ball.type !== 'red').map(ball => move(ball, ball.type === 'black' ? -shortfall / 2 : ball.type === 'pink' ? shortfall / 2 : 0)),
        ...rack.map(red => move(red, shortfall / 2)),
    ];
}

/** Gap kept between the black and the nearest red when the rack has to be moved away from it (in black ball radii) */
const BLACK_REDS_GAP = 0.5;

export class SnookrGameLoader {
    constructor(private readonly _nameResolver: ResourceNameResolver) {
    }

    /**
     * @param reds number of reds in the triangle; when omitted the game keeps the reds of its configuration
     * @param table the table (TABLE_SIZES); when omitted the game keeps the table of its configuration
     */
    async load(gameName: string, reds?: number, table?: string): Promise<SnookrGame> {
        const response = await fetch(this._nameResolver.resolveResourceName(gameName)!);
        let json = await response.json() as SnookrGameConfig;
        if (table !== undefined) {
            json = withTable(json, table);
        }
        if (reds !== undefined) {
            json.balls = withReds(json.balls, reds);
        }
        const game = new SnookrGame();

        game.setRuleset(createRuleset(json.rules));
        game.setPhysicsSettings(json.physicsSettings);
        game.setBallRandomness(json.ballRandomness);
        game.setTableSize(json.tableSize.width, json.tableSize.length);
        game.setDCenter(Point.create(json.kitchen.center.x, json.kitchen.center.y));
        game.setDRadius(json.kitchen.radius);
        game.setTableBoundaryPoints(json.tableBoundaryPoints.map(point => new SnookrTableBoundaryPoint(point.position.x, point.position.y, point.d)));
        game.setTablePots(json.tablePots.map(pot => new SnookrTablePot(pot.center.x, pot.center.y, pot.radius)));
        game.setBallSet(new SnookrBallSet(json.balls.map(ball => new SnookrBall(ball.radius, ball.type, Point.create(ball.position.x, ball.position.y)))));
        if (table !== undefined) {
            // the spots marked on the cloth are where the coloured balls stand (the black and the pink may be moved by the rack)
            const spotBalls = (['blue', 'pink', 'black'] as const).map(type => json.balls.find(ball => ball.type === type));
            game.getTable().setSpots(spotBalls.every(ball => ball) ? spotBalls.map(ball => Point.create(ball!.position.x, ball!.position.y)) : null);
        }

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
