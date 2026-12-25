import { expect, it } from 'vitest';
import type { GameSnapshot, RecordEntry } from '../match/gameRecord';
import { Point } from '../math/Point';
import { scriptShot } from './matchScript';
import { snookerGame } from '../table/testing';
import { serializeTable } from '../shots/thoughtWays';
import type { ApiState } from '../api/types';

/** The blue on its way straight into a pocket, the other balls gone */
function position() {
    const game = snookerGame();
    const balls = game.getBallSet().map(ball => ball);
    const cueBall = game.getCueBall();
    const blue = balls.find(ball => ball.getBallType() === 'blue')!;
    balls.forEach(ball => ball !== cueBall && ball !== blue && ball.setPotted());
    const table = serializeTable(game);
    const pocket = table.pockets.find(({ along, across }) => along === 'left' && across === 'top')!;
    const middle = { x: table.width / 2, y: table.length / 2 };
    const way = Math.hypot(middle.x - pocket.x, middle.y - pocket.y);
    const [ux, uy] = [(middle.x - pocket.x) / way, (middle.y - pocket.y) / way];
    const from = (distance: number) => ({ x: pocket.x + ux * distance, y: pocket.y + uy * distance });
    const [target, cue] = [from(20), from(35)];
    blue.setPosition(Point.create(target.x, target.y));
    cueBall.setPotted(false).setPosition(Point.create(cue.x, cue.y));
    const state: ApiState = {
        game: { name: 'regular', rules: '', reds: 15, table: '12' }, table,
        balls: balls.map((ball, id) => ({ id, type: ball.getBallType(), number: null, x: ball.getPosition().getX(), y: ball.getPosition().getY(), radius: ball.getBallRadius(), potted: ball.isPotted(), legalFirst: ball === blue })),
        turn: { player: 0, phase: 'aiming', inHandZone: null, callOptions: null, callRequired: false, pushOutAllowed: false, call: null },
        players: ['A', 'B'].map(name => ({ name, score: 0, break: 0, frames: 0, level: null, claude: null })),
        raceTo: 4, winner: null, notes: [[], []], clocks: { shot: null, frame: null }, question: null, maxShotPower: game.getPhysics().getSetting('maxShotPower'),
    };
    const before = { names: ['Ann', 'Claude'], seats: [{ kind: 'human' }, { kind: 'claude', level: 'pro' }], score: [12, 30], frames: [1, 2], raceTo: 3, inHand: false } as unknown as GameSnapshot;
    const speed = { x: -ux * state.maxShotPower * 0.3, y: -uy * state.maxShotPower * 0.3 };
    const id = balls.indexOf(blue);
    const entry: RecordEntry = {
        n: 7, before,
        shot: { player: 0, cueBall: cue, speed, forward: 0, side: 0, call: null },
        result: { potted: [id], firstTouched: id, points: [5, 0], message: null, winner: null },
    };
    return { game, state, entry };
}

it('tells a shot of the record: the table before with hints also for a human, what came of it and when (SNKR-185)', () => {
    const { game, state, entry } = position();
    const shot = scriptShot(game, state, entry, undefined, 144);
    expect(shot.n).toBe(7);
    expect(shot.before).toContain('next Ann aiming');
    expect(shot.before).toContain('score 12-30, frames 1-2 of 3');
    expect(shot.before).toContain('CAN PLAY pot blue>lt');
    expect(shot.after).toMatch(/^Ann \| potted blue \| first hit blue \| blue went in clean \| points 5-0 \| TIMES contact \d/);
    expect(shot.short).toBe('Ann: potted blue');
    const [pot] = shot.pots;
    expect(pot.name).toBe('blue');
    expect(pot.t).toBeGreaterThan(0.1);
    expect(pot.t).toBeLessThan(5);
});

it('does not tell how the balls went when the shot rolled again ends otherwise than in the record (SNKR-176)', () => {
    const { game, state, entry } = position();
    const missed = { ...entry, result: { ...entry.result!, potted: [], points: [0, 0] as [number, number] } };
    expect(scriptShot(game, state, missed, undefined, 144).after).not.toMatch(/went in|missed|stayed out|stopped short|cushion/);
});

it('tells a foul, the end of the visit and the frame won', () => {
    const { game, state, entry } = position();
    const cue = state.balls.findIndex(({ type }) => type === 'white');
    const next = { ...entry, shot: { ...entry.shot!, player: 1 } };
    const foul = scriptShot(game, state, { ...entry, result: { potted: [cue], firstTouched: null, points: [0, 5], message: 'snookerFoul', winner: null } }, next, 144);
    expect(foul.after).toContain('FOUL the cue ball in');
    expect(foul.after).toContain('the visit is over: a foul');
    expect(foul.short).toBe('Ann: FOUL');

    const won = scriptShot(game, state, { ...entry, result: { ...entry.result!, winner: 0 } }, undefined, 144);
    expect(won.short).toBe('Ann: potted blue — FRAME WON by Ann');
});
