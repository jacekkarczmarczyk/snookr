import { describe, expect, it } from 'vitest';
import regular from '../../../public/games/regular.json';
import { Point } from '../../math/Point';
import { TableBall } from '../../physics/TableBall';
import { TableBallSet } from '../../physics/TableBallSet';
import { Game } from '../../table/Game';
import type { GameConfig } from '../../table/GameLoader';
import { createSnookerRuleset } from '../../table/snookerGames';
import { TableBoundaryPoint } from '../../physics/TableBoundaryPoint';
import { TablePot } from '../../physics/TablePot';
import { withTable } from '../../table/tableSize';
import { playShot } from '../../shots/simulateShot';
import { pocketAim } from '../../shots/pocketAim';
import { boundsOf } from '../../shots/shotLines';
import { serializeTable } from '../../shots/thoughtWays';
import type { ClaudeLevelId } from '../../players/levels';
import { claudePlayer, LEVEL_TRAITS } from '../../players/traits';
import type { ApiState } from '../../api/types';
import { rollOf, snookerOffers } from './snookerOffers';

/** The snooker table as GameLoader makes it (without the resources) */
function snooker(size: string): Game {
    const json = withTable(structuredClone(regular) as unknown as GameConfig, size);
    const game = new Game();
    game.setRuleset(createSnookerRuleset(json.rules));
    game.setPhysicsSettings(json.physicsSettings);
    game.setTableSize(json.tableSize.width, json.tableSize.length);
    game.setDCenter(Point.create(json.kitchen.center.x, json.kitchen.center.y));
    game.setDRadius(json.kitchen.radius);
    game.setTableBoundaryPoints(json.tableBoundaryPoints.map(point => new TableBoundaryPoint(point.position.x, point.position.y, point.d)));
    game.setTablePots(json.tablePots.map(pot => new TablePot(pot.center.x, pot.center.y, pot.radius)));
    game.setBallSet(new TableBallSet(json.balls.map(ball => new TableBall(ball.radius, ball.type, Point.create(ball.position.x, ball.position.y), ball.number ?? null))));
    return game;
}

/** What the player is told: the reds are on */
function stateOf(game: Game, inHand = false, level: ClaudeLevelId = 'pro'): ApiState {
    const { aimSigma: aim, aimPerPower, eyeSigma: eye, powerSigma: power, spinSigma: spin, bridge, blunderRate: blunder } = claudePlayer(level);
    const claude = { traits: LEVEL_TRAITS[level], own: false, sees: level, errors: { aim, aimPerPower, eye, power, spin, bridge, blunder } };
    const player = (name: string) => ({ name, score: 0, break: 0, frames: 0, level, claude });
    return {
        game: { name: 'regular', rules: '', reds: 15, table: '12' },
        table: serializeTable(game),
        balls: game.getBallSet().map((ball, id) => ({
            id, type: ball.getBallType(), number: null, x: ball.getPosition().getX(), y: ball.getPosition().getY(), radius: ball.getBallRadius(),
            potted: ball.isPotted(), legalFirst: ball.getBallType() === 'red' && !ball.isPotted(),
        })),
        turn: { player: 0, phase: inHand ? 'inHand' : 'aiming', inHandZone: inHand ? 'D' : null, callOptions: null, callRequired: false, pushOutAllowed: false, call: null },
        players: [player('A'), player('B')],
        raceTo: 1, winner: null, notes: [[], []], clocks: { shot: null, frame: null }, question: null, maxShotPower: game.getPhysics().getSetting('maxShotPower'),
    };
}

/** The same places every time */
function dice(seed: number): () => number {
    let value = seed;
    return () => (value = (value * 16807) % 2147483647) / 2147483647;
}

/** The cue ball and six reds anywhere on the cloth, the colours on their spots */
function scatter(game: Game, random: () => number): void {
    const balls = game.getBallSet().map(ball => ball);
    const { width, length } = serializeTable(game);
    const reds = balls.filter(ball => ball.getBallType() === 'red');
    const loose = [game.getCueBall(), ...reds.slice(0, 6)];
    reds.slice(6).forEach(ball => ball.setPotted());
    const standing = balls.filter(ball => !ball.isPotted() && !loose.includes(ball));
    for (const ball of loose) {
        let place: Point;
        do {
            place = Point.create(9 + random() * (width - 18), 9 + random() * (length - 18));
        } while (standing.some(other => other.getPosition().getDistance(place) < 2.2));
        ball.setPotted(false).setPosition(place);
        standing.push(ball);
    }
}

describe.each(['12', '9'])('the offers on a snooker table of %s ft (SNKR-182)', size => {
    it('know how far the cue ball rolls', () => {
        const game = snooker(size);
        const { width, length } = serializeTable(game);
        const cue = game.getCueBall();
        game.getBallSet().map(ball => ball).forEach(ball => ball !== cue && ball.setPotted());
        const from = { x: width / 2, y: length - 20 };
        const { cueBall } = playShot(game, { aimAt: { x: width / 2, y: 20 }, cueBallAt: from, power: 8 });
        const way = (from.y - cueBall.getPosition().getY()) / (2 * cue.getBallRadius());
        expect(way / 64 / rollOf(stateOf(game))).toBeCloseTo(1, 1);
    });

    it('pot the ball when the hand is exact, and the hits touch a ball on', () => {
        const random = dice(42);
        const count = { offered: 0, potted: 0, hits: 0, fair: 0 };
        for (let position = 0; position < 60; position++) {
            const game = snooker(size);
            scatter(game, random);
            const { pots, hit } = snookerOffers(stateOf(game), 0);
            pots.slice(0, 3).forEach(pot => {
                count.offered++;
                count.potted += playShot(game, { aimAt: pot.aim, power: pot.power }).copies[pot.ball].isPotted() ? 1 : 0;
            });
            if (hit) {
                count.hits++;
                const { copies, shotData } = playShot(game, { aimAt: hit.aim, power: hit.power });
                count.fair += copies.indexOf(shotData.getFirstTouched() as TableBall) === hit.ball ? 1 : 0;
            }
        }
        expect(count.offered).toBeGreaterThan(100);
        // 0.93 and 0.94 while the aim left out the throw of the balls (SNKR-228)
        expect(count.potted / count.offered).toBeGreaterThan(0.95);
        expect(count.hits).toBeGreaterThan(50);
        expect(count.fair / count.hits).toBeGreaterThan(0.9);
    });

    it('know the pots off the big round jaws: a red by the cushion falls, though it has no clear way in (SNKR-217)', () => {
        const game = snooker(size);
        const balls = game.getBallSet().map(ball => ball);
        const red = balls.find(ball => ball.getBallType() === 'red')!;
        balls.forEach(ball => ball !== red && ball !== game.getCueBall() && ball.setPotted());
        const { bounds, length, pockets } = (table => ({ ...table, bounds: boundsOf(table) }))(serializeTable(game));
        const radius = red.getBallRadius();
        const x = bounds.x0 + 1.5 * radius;
        red.setPosition(Point.create(x, 0.25 * length));
        const pocket = pockets.find(each => each.x < x + 5 && each.y < 0.1 * length)!;
        const goal = pocketAim({ x, y: 0.25 * length }, pocket.mouth!, radius);
        expect(goal.clearance).toBeLessThan(0);
        // straight behind it
        const back = 0.2 * length / (0.25 * length - goal.y);
        game.getCueBall().setPosition(Point.create(x + (x - goal.x) * back, 0.25 * length + (0.25 * length - goal.y) * back));

        const { choice } = snookerOffers(stateOf(game), 0);
        expect(choice).toMatchObject({ pocket: pocket.id, ball: balls.indexOf(red) });
        expect(choice!.chance).toBeGreaterThan(0.6);
        expect(playShot(game, { aimAt: choice!.aim, power: choice!.power }).copies[choice!.ball].isPotted()).toBe(true);
    });

    it('give a weaker player a smaller chance of the same pots', () => {
        const game = snooker(size);
        scatter(game, dice(7));
        const chances = (level: ClaudeLevelId) => new Map(snookerOffers(stateOf(game, false, level), 0).pots.map(({ ball, pocket, chance }) => [`${ball}-${pocket}`, chance!]));
        const [amateur, pro] = [chances('amateur'), chances('pro')];
        expect(pro.size).toBeGreaterThan(0);
        pro.forEach((chance, pot) => expect(amateur.get(pot)).toBeLessThanOrEqual(chance));
        expect([...amateur.values()].reduce((sum, each) => sum + each)).toBeLessThan([...pro.values()].reduce((sum, each) => sum + each));
    });

    it('put the cue ball in hand into the D', () => {
        const game = snooker(size);
        scatter(game, dice(7));
        const state = stateOf(game, true);
        const { center, radius } = state.table!.d!;
        const { pots } = snookerOffers(state, 0);
        expect(pots.length).toBeGreaterThan(0);
        pots.forEach(({ place }) => {
            expect(Math.hypot(place!.x - center.x, place!.y - center.y)).toBeLessThanOrEqual(radius);
            expect(place!.y).toBeGreaterThanOrEqual(center.y);
        });
    });
});
