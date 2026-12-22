import type { SnookrGameConfig } from './SnookrGameLoader';

/**
 * Tables of snooker: 12 ft, 9 ft and 9 ft with the balls of American pool (57.15 mm). The game configurations
 * describe the 12 ft table (BASE_TABLE_SIZE), where a unit is about 26.25 mm and the snooker ball has a radius of 1
 * (52.5 mm).
 */
export const TABLE_SIZES = ['12', '9', '9p'];
export const BASE_TABLE_SIZE = '12';

export const TABLE_LABELS: Record<string, string> = { '12': '12 stóp', '9': '9 stóp', '9p': '9 stóp, bile pool' };

/** Length of the playing area in mm */
const PLAYING_LENGTH_MM: Record<string, number> = { '12': 3569, '9': 2540, '9p': 2540 };

/** Radius of the balls that replace the snooker balls (when the table has its own) */
const BALL_RADIUS: Record<string, number> = { '9p': 57.15 / 52.5 };

/** Rails: the playing area starts this far from the edge of the table (the cushion noses) */
const RAIL = 4;
/** Baulk line: distance from the bottom cushion nose */
const BAULK_DISTANCE = 28.076;
/** Black spot: distance from the top cushion nose */
const BLACK_DISTANCE = 12.343;

export interface TableSpots {
    centerX: number;
    baulkY: number;
    blueY: number;
    pinkY: number;
    blackY: number;
}

/**
 * Spots of the table of the given size (units of the configurations): the baulk line and the black spot are at the
 * same distance from the cushions on every table, blue is in the middle and pink halfway between blue and the top
 * cushion.
 */
export function getTableSpots(width: number, length: number): TableSpots {
    const playingLength = length - 2 * RAIL;
    return {
        centerX: width / 2,
        baulkY: RAIL + playingLength - BAULK_DISTANCE,
        blueY: RAIL + playingLength / 2,
        pinkY: RAIL + playingLength / 4,
        blackY: RAIL + BLACK_DISTANCE,
    };
}

/**
 * The size of the table relative to the 12 ft one (the length of the playing area).
 */
export function getTableScale(table: string): number {
    return (PLAYING_LENGTH_MM[table] ?? PLAYING_LENGTH_MM[BASE_TABLE_SIZE]) / PLAYING_LENGTH_MM[BASE_TABLE_SIZE];
}

/**
 * The configuration of a 12 ft table turned into a table of the given size: the playing area shrinks (the cushions
 * on the far side, the middle pockets and the pockets of the bottom end move closer), the balls, pockets and the D
 * keep their size, the spots keep their places relative to the table and the maximum shot power shrinks with the
 * length of the table, so that the ball rolls as many table lengths as before.
 */
export function withTable(config: SnookrGameConfig, table: string): SnookrGameConfig {
    const scale = getTableScale(table);
    const ballRadius = BALL_RADIUS[table];
    if (scale === 1 && ballRadius === undefined) {
        return config;
    }

    const { width: baseWidth, length: baseLength } = config.tableSize;
    const width = 2 * RAIL + (baseWidth - 2 * RAIL) * scale;
    const length = 2 * RAIL + (baseLength - 2 * RAIL) * scale;
    const [deltaWidth, deltaLength] = [baseWidth - width, baseLength - length];

    const shift = ({ x, y }: { x: number; y: number }) => ({
        x: x > baseWidth / 2 ? x - deltaWidth : x,
        y: Math.abs(y - baseLength / 2) < 6 ? y - deltaLength / 2 : y > baseLength / 2 ? y - deltaLength : y,
    });

    const baseSpots = getTableSpots(baseWidth, baseLength);
    const spots = getTableSpots(width, length);
    const spotShift = (type: string): number => {
        switch (type) {
            case 'blue':
                return spots.blueY - baseSpots.blueY;
            case 'pink':
            case 'red':
                return spots.pinkY - baseSpots.pinkY;
            case 'black':
                return spots.blackY - baseSpots.blackY;
            default:
                // white, yellow, green and brown: on the baulk line
                return spots.baulkY - baseSpots.baulkY;
        }
    };

    const physicsSettings = { ...config.physicsSettings };
    if (physicsSettings.maxShotPower !== undefined) {
        physicsSettings.maxShotPower *= scale;
    }

    return {
        ...config,
        physicsSettings,
        tableSize: { width, length },
        kitchen: { ...config.kitchen, center: { x: spots.centerX, y: spots.baulkY } },
        tableBoundaryPoints: config.tableBoundaryPoints.map(point => ({ ...point, position: shift(point.position) })),
        tablePots: config.tablePots.map(pot => ({ ...pot, center: shift(pot.center) })),
        balls: config.balls.map(ball => ({
            ...ball,
            radius: ballRadius ?? ball.radius,
            position: { x: ball.position.x - deltaWidth / 2, y: ball.position.y + spotShift(ball.type) },
        })),
    };
}
