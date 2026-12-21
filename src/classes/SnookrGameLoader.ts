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

export class SnookrGameLoader {
    constructor(private readonly _nameResolver: ResourceNameResolver) {
    }

    async load(gameName: string): Promise<SnookrGame> {
        const response = await fetch(this._nameResolver.resolveResourceName(gameName)!);
        const json = await response.json() as SnookrGameConfig;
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
