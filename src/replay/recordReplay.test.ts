import { describe, expect, it } from 'vitest';
import { RECORD_FORMAT } from '../match/gameRecord';
import type { GameRecord, GameSnapshot, RecordEntry } from '../match/gameRecord';
import type { GameState } from '../match/gameState';
import { Point } from '../math/Point';
import { TableBall } from '../physics/TableBall';
import { PHYSICS_VERSION } from '../physics/flatPhysics';
import { DEFAULT_TUNING, getPhysicsTuning, tunePhysics } from '../physics/realPhysics';
import { ball, ballSet } from '../physics/testing';
import { readReplayFile, RecordReplay } from './recordReplay';
import type { ReplayClock, ReplayHost, ReplayRecord } from './recordReplay';
import type { ApiSay } from '../api/types';
import { recordedTable } from '../table/testing';
import { texts } from '../texts/i18n';

function snapshot(n: number): GameSnapshot {
    return {
        names: ['Ann', 'Bob'],
        raceTo: 3,
        balls: [{ x: 10, y: 10, potted: false, number: null }, { x: 20, y: 20 + n, potted: false, number: 1 }],
    } as unknown as GameSnapshot;
}

function entry(n: number, extra: Partial<RecordEntry> = {}): RecordEntry {
    return {
        n,
        before: snapshot(n),
        shot: { player: n % 2, cueBall: { x: n, y: 1 }, speed: { x: n, y: -n }, forward: 0.5, side: -0.25, call: null },
        ...extra,
    };
}

function record(entries: RecordEntry[], extra: Partial<ReplayRecord> = {}): ReplayRecord {
    return { format: RECORD_FORMAT, physics: PHYSICS_VERSION, tableShape: recordedTable(), id: 'r', started: '', game: 'regular', rules: '', names: ['Ann', 'Bob'], entries, ...extra };
}

/** The game: what the replay did to it, in order; a shot rolls for one frame */
function fakeGame() {
    const log: string[] = [];
    const white = ball('white', 10, 10);
    // the 1: the commentary for the replay waits for a pot by the number of the ball
    const red = new TableBall(1, 'pool', Point.create(20, 20), 1);
    const balls = ballSet(white, red);
    const gameState = {
        players: [{ name: '' }, { name: '' }],
        raceTo: 0,
        currentGameState: { playing: false },
        spinPower: { setPower: (forward: number, side: number) => log.push(`spin ${forward},${side}`) },
    } as unknown as GameState;
    const host: ReplayHost = {
        findGame: () => ({ getBallSet: () => balls, getCueBall: () => white }) as never,
        getGameState: () => gameState,
        restore: before => {
            log.push(`restore ${before.balls[1].y}`);
            return null;
        },
        placeCueBall: position => {
            log.push(`place ${position.getX()},${position.getY()}`);
            return true;
        },
        setCall: call => log.push(`call ${JSON.stringify(call)}`),
        showAim: target => log.push(target ? 'aim' : 'no aim'),
        shotFired: ({ speed }) => {
            log.push(`shot ${speed.getX()},${speed.getY()}`);
            gameState.currentGameState.playing = true;
        },
    };
    const said: string[] = [];
    const say = (line: ApiSay, player?: number) => said.push(`${player ?? '-'} ${line.kind}: ${line.text}`);
    const clock: ReplayClock = {
        // a macrotask: the waiting while paused must let the test go on
        sleep: () => new Promise(resolve => setTimeout(resolve, 0)),
        frame: () => {
            // the shot: the red potted, the balls stop
            red.setPotted();
            gameState.currentGameState.playing = false;
            return Promise.resolve();
        },
        now: () => 0,
    };
    return { log, said, host, say, clock, gameState };
}

describe('the replay of a record', () => {
    it('sets up the table before every shot and fires the shot as it was, from … to', async () => {
        const game = fakeGame();
        const replay = new RecordReplay(game.host, game.say, record([entry(1), entry(2), entry(3)]), { from: 2 }, game.clock);

        expect(await replay.play()).toBeNull();

        expect(game.log).toEqual([
            'restore 22', 'place 2,1', 'spin 0.5,-0.25', 'no aim', 'spin 0.5,-0.25', 'shot 2,-2',
            'restore 23', 'place 3,1', 'spin 0.5,-0.25', 'no aim', 'spin 0.5,-0.25', 'shot 3,-3',
        ]);
        expect(game.gameState.players.map(player => player.name)).toEqual(['Ann', 'Bob']);
        expect(game.gameState.raceTo).toBe(3);
        expect(replay.done).toBe(true);
    });

    it('waits while paused before the next shot, and stops', async () => {
        const game = fakeGame();
        const seats: GameSnapshot['seats'] = [{ kind: 'human' }, { kind: 'claude', level: 'club' }];
        const replay = new RecordReplay(game.host, game.say, record([entry(1, { before: { ...snapshot(1), seats } }), entry(2)]), {}, game.clock);
        replay.pause();
        const playing = replay.play();
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(game.log).toEqual([]);
        // who played is known while it waits (SNKR-204)
        expect(game.gameState.players.map(player => player.name)).toEqual(['Ann', 'Bob']);
        expect(replay.state.seats).toEqual(seats);

        replay.resume();
        replay.stop();
        expect(await playing).toBeNull();
        expect(game.log.filter(line => line.startsWith('shot'))).toEqual([]);
    });

    it('says the plan of the player and the commentary for the replay at its moments', async () => {
        const game = fakeGame();
        const replayRecord = record([entry(1, { said: [{ player: 1, kind: 'plan', text: 'the red', plan: [{ ball: 1, pocket: 2 }] }, { player: null, kind: 'commentary', text: 'live words' }] })], {
            replayCommentary: {
                cues: [
                    { n: 1, at: 'rest', text: 'after' },
                    { n: 1, at: 'pot', ball: 1, text: 'in!' },
                    { n: 1, at: 'before', text: 'he aims' },
                ],
            },
        });

        await new RecordReplay(game.host, game.say, replayRecord, {}, game.clock).play();

        expect(game.said).toEqual(['1 plan: the red', '- commentary: he aims', '- commentary: in!', '- commentary: after']);
    });

    it('says the live commentary when asked (or when the record has none for the replay)', async () => {
        const game = fakeGame();
        const live = record([entry(1, { said: [{ player: null, kind: 'commentary', text: 'live words' }] })]);

        const replay = new RecordReplay(game.host, game.say, live, { plan: false }, game.clock);
        await replay.play();

        expect(replay.state.commentary).toBe('live');
        expect(game.said).toEqual(['- commentary: live words']);
    });

    it('declares the call of the shot (the ball by its number now)', async () => {
        const game = fakeGame();
        await new RecordReplay(game.host, game.say, record([entry(1, { shot: { ...entry(1).shot!, call: { safety: true } } })]), {}, game.clock).play();
        expect(game.log).toContain('call {"safety":true}');
    });

    it('plays every shot with the physics of the table then (SNKR-190); a record without it with the balanced one', async () => {
        const game = fakeGame();
        const resistances: number[] = [];
        const { shotFired } = game.host;
        game.host.shotFired = (shot) => {
            resistances.push(getPhysicsTuning().rollingResistance);
            shotFired(shot);
        };
        const tuning = (rollingResistance: number) => ({ ...DEFAULT_TUNING, rollingResistance });
        tunePhysics(tuning(0.02));
        await new RecordReplay(game.host, game.say, record([entry(1)]), {}, game.clock).play();
        await new RecordReplay(game.host, game.say, record([entry(1, { tuning: tuning(0.005) }), entry(2), entry(3, { tuning: tuning(0.015) })]), {}, game.clock).play();
        // from the second shot on: with the physics of the first one
        await new RecordReplay(game.host, game.say, record([entry(1, { tuning: tuning(0.006) }), entry(2)]), { from: 2 }, game.clock).play();
        tunePhysics();

        expect(resistances).toEqual([DEFAULT_TUNING.rollingResistance, 0.005, 0.005, 0.015, 0.006]);
    });

    it('strikes the cue ball where it was struck, also when the game would not put it there now (SNKR-195)', async () => {
        const game = fakeGame();
        game.host.placeCueBall = () => false;
        let struckAt: number[] = [];
        const { shotFired } = game.host;
        game.host.shotFired = (shot) => {
            const at = game.host.findGame()!.getCueBall().getPosition();
            struckAt = [at.getX(), at.getY()];
            shotFired(shot);
        };
        await new RecordReplay(game.host, game.say, record([entry(3)]), {}, game.clock).play();
        expect(struckAt).toEqual([3, 1]);
    });
});

describe('the file of a record', () => {
    it('is a record, or a match of the series with the commentary for the replay', () => {
        const plain: GameRecord = record([entry(1)]);
        expect(readReplayFile(plain)).toBe(plain);
        const cues = [{ n: 1, at: 'before' as const, text: 'x' }];
        expect(readReplayFile({ record: plain, replayCommentary: { cues } })).toEqual({ ...plain, replayCommentary: { cues } });
    });

    it('says what is wrong', () => {
        expect(readReplayFile({ hello: 1 })).toBe('not a record of a game (no entries)');
        expect(readReplayFile(null)).toBe('not a record of a game (no entries)');
        expect(readReplayFile(record([{ n: 1, before: snapshot(1) }]))).toBe('the record has no shot');
        expect(readReplayFile(record([entry(1)], { tableShape: undefined }))).toBe('the record has no table');
        const table = recordedTable();
        expect(readReplayFile(record([entry(1)], { tableShape: { ...table, boundary: table.boundary.slice(1) } }))).toBe('the record has no table');
    });

    it('is not played when its version is not compatible, and says why (SNKR-195)', () => {
        const { troubles } = texts().ui.replay;
        expect(readReplayFile(record([entry(1)], { format: undefined }))).toBe(troubles.older);
        expect(readReplayFile(record([entry(1)], { physics: '1.0' }))).toBe(troubles.older);
        expect(readReplayFile({ record: record([entry(1)], { format: '99.0' }) })).toBe(troubles.newer);
    });
});
