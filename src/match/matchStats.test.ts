import { describe, expect, it } from 'vitest';
import { MatchStats, potSuccess, scoresPoints } from './matchStats';

const pot = (player: number, potted = 1, points: [number, number] = [0, 0]) => ({ player, potted, foul: false, points });
const miss = (player: number) => ({ player, potted: 0, foul: false, points: [0, 0] as [number, number] });
const foul = (player: number, points: [number, number] = [0, 0]) => ({ player, potted: 0, foul: true, points });

describe('the statistics of the match (SNKR-91)', () => {
    it('counts the shots, the pots and the fouls of each player in the frame', () => {
        const stats = new MatchStats();
        [pot(0), pot(0, 2), miss(0), foul(1), pot(0), miss(0)].forEach(shot => stats.shot(shot));

        const frame = stats.frameOver(0);

        expect(frame.frame).toBe(1);
        expect(frame.winner).toBe(0);
        expect(frame.players[0]).toMatchObject({ shots: 5, pottingShots: 3, balls: 4, fouls: 0, visits: 2 });
        expect(frame.players[1]).toMatchObject({ shots: 1, pottingShots: 0, balls: 0, fouls: 1, visits: 1 });
        expect(potSuccess(frame.players[0])).toBe(60);
        expect(potSuccess(frame.players[1])).toBe(0);
        expect(scoresPoints(frame.players)).toBe(false);
    });

    it('takes the balls of a visit as the run (pool)', () => {
        const stats = new MatchStats();
        [pot(0), pot(0), pot(0), miss(0), pot(1), miss(1), pot(0), pot(0)].forEach(shot => stats.shot(shot));

        const [first, second] = stats.frameOver(0).players;

        expect(first.bestRun).toBe(3);
        expect(second.bestRun).toBe(1);
    });

    it('takes the points of a visit as the break (snooker); the points of a foul go to the opponent, not to a break', () => {
        const stats = new MatchStats();
        // red 1, black 7, red 1, then a foul of 4 for the opponent, who pots a red
        [pot(0, 1, [1, 0]), pot(0, 1, [7, 0]), pot(0, 1, [1, 0]), foul(0, [0, 4]), pot(1, 1, [0, 1])].forEach(shot => stats.shot(shot));

        const [first, second] = stats.frameOver(0).players;

        expect(first).toMatchObject({ bestBreak: 9, points: 9, fouls: 1, bestRun: 3 });
        expect(second).toMatchObject({ bestBreak: 1, points: 5 });
        expect(scoresPoints([first, second])).toBe(true);
    });

    it('ends a visit with a foul even when the player plays on', () => {
        const stats = new MatchStats();
        [pot(0), pot(0), foul(0), pot(0)].forEach(shot => stats.shot(shot));

        expect(stats.frameOver(0).players[0]).toMatchObject({ bestRun: 2, visits: 2 });
    });

    it('sums the frames for the match, the best run of all of them, and their time', () => {
        let now = 0;
        const stats = new MatchStats(() => now);
        [pot(0), pot(0), miss(0)].forEach(shot => stats.shot(shot));
        now = 60000;
        expect(stats.frameOver(0).duration).toBe(60000);
        [pot(1), pot(1), pot(1), miss(1), foul(0)].forEach(shot => stats.shot(shot));
        now = 90000;
        expect(stats.frameOver(1).duration).toBe(30000);

        const [first, second] = stats.getMatch();

        expect(stats.getFrames().map(frame => frame.winner)).toEqual([0, 1]);
        expect(first).toMatchObject({ shots: 4, balls: 2, fouls: 1, bestRun: 2 });
        expect(second).toMatchObject({ shots: 4, balls: 3, fouls: 0, bestRun: 3 });
        expect(stats.getDuration()).toBe(90000);
    });

    it('has no success without shots', () => {
        expect(potSuccess(new MatchStats().getMatch()[0])).toBeNull();
    });
});
