import { describe, expect, it } from 'vitest';
import type { SnookrGameConfig } from './SnookrGameLoader';
import { withReds } from './SnookrGameLoader';
import { getTableScale, getTableSpots, TABLE_SIZES, withTable } from './snookrTableSize';

const config: SnookrGameConfig = {
    resources: {},
    physicsSettings: { maxShotPower: 8.5 },
    ballRandomness: 0,
    tableSize: { width: 75.733, length: 143.962 },
    kitchen: { center: { x: 37.867, y: 111.886 }, radius: 11 },
    tableBoundaryPoints: [
        { position: { x: 4, y: 68.867 }, d: 1 },
        { position: { x: 4, y: 7 }, d: 2.5 },
        { position: { x: 71.734, y: 136.967 }, d: 2.5 },
        { position: { x: 75.734, y: 73.53 }, d: 0 },
    ],
    tablePots: [
        { center: { x: 4.3, y: 4.29 }, radius: 3 },
        { center: { x: 73.434, y: 71.981 }, radius: 3 },
        { center: { x: 71.434, y: 139.65 }, radius: 3 },
    ],
    balls: [
        { type: 'white', radius: 1, position: { x: 43.429, y: 111.886 } },
        { type: 'brown', radius: 1, position: { x: 37.867, y: 111.886 } },
        { type: 'blue', radius: 1, position: { x: 37.867, y: 71.981 } },
        { type: 'pink', radius: 1, position: { x: 37.867, y: 37.99 } },
        { type: 'black', radius: 1, position: { x: 37.867, y: 16.343 } },
        { type: 'red', radius: 1, position: { x: 37.867, y: 35.984 } },
    ],
};

const ball = (result: SnookrGameConfig, type: string) => result.balls.find(item => item.type === type)!;

describe('table size', () => {
    it('keeps the 12 ft configuration as it is', () => {
        expect(withTable(config, '12')).toBe(config);
    });

    it('knows the tables', () => {
        expect(TABLE_SIZES).toEqual(['12', '9', '9p']);
        expect(getTableScale('12')).toBe(1);
        expect(getTableScale('9')).toBeCloseTo(0.7117, 3);
        expect(getTableScale('9p')).toBe(getTableScale('9'));
    });

    it('plays the pool balls on the 9 ft table: bigger balls, the same table', () => {
        const snooker = withTable(config, '9');
        const pool = withTable(config, '9p');
        expect(pool.tableSize).toEqual(snooker.tableSize);
        expect(pool.balls.every(item => item.radius === 57.15 / 52.5)).toBe(true);
        expect(snooker.balls.every(item => item.radius === 1)).toBe(true);
    });

    it('puts the spots of the 12 ft table where the configuration has them', () => {
        const spots = getTableSpots(75.733, 143.962);
        expect(spots.baulkY).toBeCloseTo(111.886, 3);
        expect(spots.blueY).toBeCloseTo(71.981, 3);
        expect(spots.pinkY).toBeCloseTo(37.99, 2);
        expect(spots.blackY).toBeCloseTo(16.343, 3);
    });

    it('shrinks the playing area of the 9 ft table by its length', () => {
        const table = '9';
        const result = withTable(config, table);
        const scale = getTableScale(table);
        expect(result.tableSize.length - 8).toBeCloseTo(135.962 * scale, 6);
        expect(result.tableSize.width - 8).toBeCloseTo(67.733 * scale, 6);
        expect(result.physicsSettings.maxShotPower).toBeCloseTo(8.5 * scale, 6);
    });

    it('moves the far cushions and pockets, keeps the near ones and the sizes of the pockets', () => {
        const result = withTable(config, '9');
        const { width, length } = result.tableSize;
        expect(result.tablePots[0]).toEqual(config.tablePots[0]);
        expect(result.tablePots[2].center.x).toBeCloseTo(width - 4.3 - 0.0, 0);
        expect(result.tablePots[2].center.y).toBeCloseTo(length - (143.962 - 139.65), 6);
        expect(result.tablePots[1].center.y).toBeCloseTo(length / 2, 1);
        expect(result.tablePots.every(pot => pot.radius === 3)).toBe(true);
        expect(result.tableBoundaryPoints[1].position).toEqual({ x: 4, y: 7 });
        expect(result.tableBoundaryPoints[2].position.y).toBeCloseTo(length - (143.962 - 136.967), 6);
    });

    it('keeps the balls and the D the same size and puts them on the spots of the table', () => {
        const result = withTable(config, '9');
        const spots = getTableSpots(result.tableSize.width, result.tableSize.length);
        expect(result.kitchen).toEqual({ center: { x: spots.centerX, y: spots.baulkY }, radius: 11 });
        expect(ball(result, 'brown').position.y).toBeCloseTo(spots.baulkY, 6);
        expect(ball(result, 'blue').position.y).toBeCloseTo(spots.blueY, 3);
        expect(ball(result, 'pink').position.y).toBeCloseTo(spots.pinkY, 2);
        expect(ball(result, 'black').position.y).toBeCloseTo(spots.blackY, 3);
        expect(ball(result, 'white').position.x - ball(result, 'brown').position.x).toBeCloseTo(43.429 - 37.867, 6);
        expect(result.balls.every(item => item.radius === 1)).toBe(true);
    });

    it('moves the black off the reds on the 9 ft table with the pool balls, and only there', () => {
        const clearance = (table: string) => {
            const result = withReds(withTable(config, table).balls, 15);
            const black = ball({ ...config, balls: result }, 'black');
            return Math.min(...result.filter(item => item.type === 'red').map(red =>
                Math.hypot(red.position.x - black.position.x, red.position.y - black.position.y) - red.radius - black.radius));
        };

        // a clear gap of half a ball radius, made up by moving the black away and the pink with the reds the other way
        expect(clearance('9p')).toBeGreaterThanOrEqual(0.5 * 57.15 / 52.5 - 1e-9);
        const poolBalls = withReds(withTable(config, '9p').balls, 15);
        const poolSpots = getTableSpots(withTable(config, '9p').tableSize.width, withTable(config, '9p').tableSize.length);
        expect(ball({ ...config, balls: poolBalls }, 'black').position.y).toBeLessThan(poolSpots.blackY);
        expect(ball({ ...config, balls: poolBalls }, 'pink').position.y).toBeGreaterThan(poolSpots.pinkY);
        expect(clearance('9')).toBeGreaterThan(0);
        const spot = getTableSpots(withTable(config, '9').tableSize.width, withTable(config, '9').tableSize.length).blackY;
        expect(ball({ ...config, balls: withReds(withTable(config, '9').balls, 15) }, 'black').position.y).toBeCloseTo(spot, 3);
    });

    it('racks the reds against the pink on the small table', () => {
        const result = withTable(config, '9');
        const rack = withReds(result.balls, 15).filter(item => item.type === 'red');
        const pink = ball(result, 'pink');
        expect(rack).toHaveLength(15);
        expect(pink.position.y - rack[0].position.y).toBeGreaterThanOrEqual(2);
        expect(pink.position.y - rack[0].position.y).toBeLessThan(2.1);
    });
});
