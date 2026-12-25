import { describe, expect, it } from 'vitest';
import { situation } from '../../scripts/claudeCommentary.mjs';
import type { ApiState } from '../api/types';
import { rulesText } from '../commentary/rulesOfGames';
import { GAMES } from '../table/disciplines';
import { POOL_GAMES } from '../table/poolGames';
import { describeMatch, rulesOf } from './matchFacts';
import type { MatchSetup } from './matchFacts';

const match = (setup: Partial<MatchSetup>): MatchSetup => ({ game: '9ball', rules: '', table: '9', reds: 15, raceTo: 4, breaks: 'alternate', clock: false, ...setup });

describe('the match told to the commentator (SNKR-213)', () => {
    it('has the rules of every game and variant of the welcome screen, no snooker for pool', () => {
        [...GAMES.snooker, ...GAMES.pool].forEach(({ id }) => {
            (POOL_GAMES[id] ?? [{ id: '' }]).forEach(variant => {
                const name = rulesOf(id, variant.id);
                expect(rulesText(name), `${id}.${variant.id}`).toMatch(/^# Zasady: /);
                expect(name === 'snooker' || name === 'shootout').toBe(!(id in POOL_GAMES));
            });
        });
        // how the balls are named aloud: by the colour where they have no numbers
        const naming = (game: string, rules: string) => /\*\*Jak nazywać bile:\*\* (kolorem|numerem)/.exec(rulesText(rulesOf(game, rules)))?.[1];
        [...GAMES.snooker, ...GAMES.pool].forEach(({ id }) => (POOL_GAMES[id] ?? [null]).forEach(variant => {
            expect(naming(id, variant?.id ?? ''), `${id}.${variant?.id ?? ''}`).toBe(variant?.skin === 'numbered' ? 'numerem' : 'kolorem');
        }));
        expect(rulesText(rulesOf('8ball', 'english'))).toContain('dwie wizyty');
        expect(rulesText(rulesOf('8ball', 'wpa'))).not.toContain('dwie wizyty');
        // WPA 8.1, 8.13: one free shot, no second visit
        expect(rulesText(rulesOf('8ball', 'blackball'))).toContain('To jedno uderzenie, a nie');
        expect(describeMatch(match({ game: '8ball', rules: 'blackball', table: '7e' })).setup).toContain('8-ball | WPA Blackball: one free shot after a foul');
        expect(rulesText(rulesOf('shootout', ''))).toContain('10 minut');
    });

    it('tells the rules of 9-ball chosen one by one', () => {
        expect(describeMatch(match({ rules: 'box' }))).toEqual({
            rules: '9ball',
            setup: '9-ball | the break from the break box only (the middle of the kitchen) | the three-ball rule on the break: no | the 9 on the foot spot | table 9 ft | no shot clock | the first to win 4 frames | the players break in turn',
        });
        expect(describeMatch(match({ rules: 'threeballs-onespot' })).setup).toContain('the whole kitchen, no break box | the three-ball rule on the break: yes | the 1 on the foot spot');
    });

    it('tells the variant, the clock, the reds and who breaks', () => {
        const early = describeMatch(match({ game: '10ball', rules: 'early', clock: true, breaks: 'winner' })).setup;
        expect(early).toContain('early ten: the 10 called and potted wins at any time');
        expect(early).toContain('shot clock 30 s, one extension of 30 s a frame');
        expect(early).toContain('the winner of a frame breaks the next one');
        expect(describeMatch(match({ game: 'regular', table: '12', reds: 6 })).setup).toBe('snooker | 6 reds (Six Reds Snooker) | table 12 ft | the first to win 4 frames | the players break in turn');
    });

    it('puts what the board says of the players into the line, the one at the table first, and where the cue ball in hand goes', () => {
        const player = (name: string) => ({ name, score: 0, break: 0, frames: 0, level: 'pro', claude: null });
        const line = (notes: ApiState['notes'], turn: Partial<ApiState['turn']> = {}) => situation({
            players: [player('Ann'), player('Bob')], raceTo: 4, notes, turn: { player: 1, phase: 'aiming', inHandZone: null, ...turn },
        } as unknown as ApiState, { balls: 'cue 1,1', options: [], places: {} }).join(' | ');
        expect(line([[{ kind: 'twoFoulsInRow' }], [{ kind: 'ballOn', number: 3 }, { kind: 'pushOutAllowed' }]]))
            .toContain('aiming | Bob: may push out | Ann: has two fouls in a row, the third one loses the rack | cue 1,1');
        expect(line([[{ kind: 'snookersRequired', count: 2 }], [{ kind: 'freeBall' }, { kind: 'frameBall' }]])).toContain('Bob: has a FREE BALL, on the FRAME BALL | Ann: NEEDS 2 SNOOKERS');
        expect(line([[], [{ kind: 'break' }]], { phase: 'inHand', inHandZone: 'breakBox' })).toContain('next Bob (pro) inHand in the break box | Bob: the opening break');
        expect(line([[], []])).toMatch(/^next Bob \(pro\) aiming \| cue 1,1/);
    });

    it('does not tell what a record does not know', () => {
        const { setup } = describeMatch(match({ breaks: undefined, clock: undefined, raceTo: 1 }));
        expect(setup).not.toMatch(/clock|break in turn|breaks the next/);
        expect(setup).toContain('a match of one frame');
    });
});
