import { describe, expect, it } from 'vitest';
import regular from '../../../public/games/regular.json';
import { Point } from '../../classes/Point';
import { SnookrBall } from '../../classes/SnookrBall';
import { SnookrBallSet } from '../../classes/SnookrBallSet';
import { SnookrGame } from '../../classes/SnookrGame';
import type { SnookrGameConfig } from '../../classes/SnookrGameLoader';
import { createSnookerRuleset } from '../../classes/snookrSnookerGames';
import { SnookrTableBoundaryPoint } from '../../classes/SnookrTableBoundaryPoint';
import { SnookrTablePot } from '../../classes/SnookrTablePot';
import { withTable } from '../../classes/snookrTableSize';
import { playShot } from '../simulateShot';
import { serializeTable } from '../thoughtWays';
import type { ClaudeLevelId } from '../levels';
import { claudePlayer, LEVEL_TRAITS } from '../traits';
import type { ApiState } from '../types';
import { rollOf, snookerOffers } from './snookerOffers';

/** The snooker table as SnookrGameLoader makes it (without the resources) */
function snooker(size: string): SnookrGame {
    const json = withTable(structuredClone(regular) as unknown as SnookrGameConfig, size);
    const game = new SnookrGame();
    game.setRuleset(createSnookerRuleset(json.rules));
    game.setPhysicsSettings(json.physicsSettings);
    game.setTableSize(json.tableSize.width, json.tableSize.length);
    game.setDCenter(Point.create(json.kitchen.center.x, json.kitchen.center.y));
    game.setDRadius(json.kitchen.radius);
    game.setTableBoundaryPoints(json.tableBoundaryPoints.map(point => new SnookrTableBoundaryPoint(point.position.x, point.position.y, point.d)));
    game.setTablePots(json.tablePots.map(pot => new SnookrTablePot(pot.center.x, pot.center.y, pot.radius)));
    game.setBallSet(new SnookrBallSet(json.balls.map(ball => new SnookrBall(ball.radius, ball.type, Point.create(ball.position.x, ball.position.y), ball.number ?? null))));
    return game;
}

/** What the player is told: the reds are on */
function stateOf(game: SnookrGame, inHand = false, level: ClaudeLevelId = 'pro'): ApiState {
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
        turn: { player: 0, phase: inHand ? 'inHand' : 'aiming', inHandZone: inHand ? 'D' : null, callOptions: null, pushOutAllowed: false, call: null },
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
function scatter(game: SnookrGame, random: () => number): void {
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
                count.fair += copies.indexOf(shotData.getFirstTouched() as SnookrBall) === hit.ball ? 1 : 0;
            }
        }
        expect(count.offered).toBeGreaterThan(100);
        expect(count.potted / count.offered).toBeGreaterThan(0.9);
        expect(count.hits).toBeGreaterThan(50);
        expect(count.fair / count.hits).toBeGreaterThan(0.9);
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
