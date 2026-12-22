import { beforeEach, describe, expect, it } from 'vitest';
import type { ShotChoice, FrameState } from '../rules';
import { ball } from '../rules/testing';
import { setLocale } from './i18n';
import { describeChoice, describeChoices, describeFouls, describeMessage, describeNote } from './rulesTexts';
import type { RulesTextContext } from './rulesTexts';

beforeEach(() => setLocale('pl'));

const context: RulesTextContext = { names: ['Ala', 'Ola'], skin: 'numbered' };
const state: FrameState = { player: 1 };

function choice(option?: ShotChoice<FrameState>['option']): ShotChoice<FrameState> {
    return { option, state, cueBallInHand: false };
}

describe('the texts of the rules', () => {
    it('snooker foul: the fouls, the penalty, the choices', () => {
        const blue = ball('blue');
        const choices = [
            choice({ kind: 'turn', player: 1, how: 'plays', ballOn: { kind: 'red' }, inHand: 'D' }),
            choice({ kind: 'turn', player: 0, how: 'again', ballOn: { kind: 'red' } }),
            choice({ kind: 'restore', player: 0, miss: { count: 1, max: 3 } }),
        ];
        const message = describeMessage({
            kind: 'snookerFoul',
            offender: 0,
            fouls: [{ kind: 'wrongBallFirst', hit: blue, ballOn: { kind: 'red' } }, { kind: 'cueBallPotted' }],
            penalty: 5,
            decides: true,
            inHandAnywhere: false,
            missWarning: true,
        }, choices, context);

        expect(message).toEqual({
            title: 'Faul: Ala · decyduje Ola',
            description: 'Najpierw trafiona: niebieska, grana: czerwona, biała wpadła do łuzy.\nOla: +5 pkt'
                + '\nOstrzeżenie: przy kolejnym missie Ola może zagrać białą z dowolnego miejsca.',
        });
        expect(describeChoices(choices, context)).toEqual([
            'Ola gra: czerwona, bila w ręku w D',
            'Ala gra ponownie z tej pozycji: czerwona',
            'Miss 1/3: bile wracają, Ala gra ponownie',
        ]);
        expect(describeChoice({ kind: 'turn', player: 1, how: 'plays', ballOn: { kind: 'freeBall', color: 'yellow' }, inHand: 'anywhere', miss: { count: 5, max: 5 } }, context))
            .toBe('Miss 5/5: Ola gra: free ball (żółta), bila w ręku na całym stole');
    });

    it('pool foul with one choice: the choice in the description, "Graj" on the button', () => {
        const choices = [choice({ kind: 'turn', player: 1, how: 'fromPosition' })];
        expect(describeMessage({ kind: 'poolFoul', offender: 0, foul: { kind: 'noRailAfterContact' }, decides: null, pointsLost: 1, foulsInRow: 2 }, choices, context)).toEqual({
            title: 'Faul: Po trafieniu żadna bila nie dotknęła bandy',
            description: 'Ala −1. Ola gra z tej pozycji. Ala ma dwa faule z rzędu',
        });
        expect(describeChoices(choices, context)).toEqual(['Graj']);
    });

    it('pool foul: the ball by its number, the decision of the other player', () => {
        const nine = Object.assign(ball('pool'), { getBallNumber: () => 9 });
        const choices = [
            choice({ kind: 'turn', player: 1, how: 'fromPosition', visits: 2 }),
            choice({ kind: 'turn', player: 1, how: 'plays', visits: 2, inHand: 'baulk' }),
        ];
        expect(describeMessage({ kind: 'poolFoul', offender: 0, foul: { kind: 'wrongBallFirst', hit: nine, ballOn: { kind: 'number', number: 3 } }, decides: 1 }, choices, context).title)
            .toBe('Faul: Najpierw trafiona: 9, grana: 3 · decyduje Ola');
        expect(describeChoices(choices, context)).toEqual(['Ola gra z tej pozycji, dwie wizyty', 'Ola gra, dwie wizyty, bila w ręku w baulk']);
    });

    it('the groups are named after the balls', () => {
        expect(describeChoice({ kind: 'group', player: 0, group: 'low' }, context)).toBe('Pełne');
        expect(describeChoice({ kind: 'group', player: 0, group: 'high' }, { ...context, skin: 'redYellow' })).toBe('Żółte');
        expect(describeNote({ kind: 'group', group: 'high' }, context)).toEqual({ text: 'Połówki' });
    });

    it('the fouls in one sentence', () => {
        expect(describeFouls([])).toBe('Faul');
        expect(describeFouls([{ kind: 'time' }])).toBe('Czas na uderzenie minął');
        expect(describeFouls([{ kind: 'wrongPot', balls: [ball('pink'), ball('black')] }])).toBe('Wbita niewłaściwa bila: różowa, czarna');
    });

    it('messages without a foul', () => {
        expect(describeMessage({ kind: 'illegalBreak', decides: 1, shortfall: { unit: 'rails', reached: 3, required: 4 } }, [], context)).toEqual({
            title: 'Nieprawidłowe rozbicie · decyduje Ola',
            description: 'Bez wbitej bili do band doszło 3 z 4 wymaganych bil.',
        });
        expect(describeMessage({ kind: 'deciderAttempt', player: 0, potted: true, pots: [1, 0], winner: null, next: 1 }, [], context)).toEqual({
            title: 'Dogrywka: Ala: wbita · 1:0',
            description: 'Próbuje Ola.',
        });
        expect(describeMessage({ kind: 'timeUp', scores: [12, 30], winner: 1 }, [], context)).toEqual({
            title: 'Koniec czasu · 12:30',
            description: 'Frejma wygrywa Ola.',
        });
    });

    it('the notes', () => {
        expect(describeNote({ kind: 'snookersRequired', count: 2 }, context)).toEqual({ text: 'Potrzebne snookery:', value: 2 });
        expect(describeNote({ kind: 'pocket', side: 'left' }, context)).toEqual({ text: 'Łuza:', value: 'lewa' });
        expect(describeNote({ kind: 'deciderPots', pots: 1, attempts: 2 }, context)).toEqual({ text: 'Niebieska:', value: '1/2' });
    });
});

describe('the texts of the rules in English', () => {
    beforeEach(() => setLocale('en'));

    it('snooker foul: the fouls, the penalty, the choices', () => {
        const choices = [
            choice({ kind: 'turn', player: 1, how: 'plays', ballOn: { kind: 'red' }, inHand: 'D' }),
            choice({ kind: 'turn', player: 0, how: 'again', ballOn: { kind: 'red' } }),
            choice({ kind: 'restore', player: 0, miss: { count: 1, max: 3 } }),
        ];
        const message = describeMessage({
            kind: 'snookerFoul',
            offender: 0,
            fouls: [{ kind: 'wrongBallFirst', hit: ball('blue'), ballOn: { kind: 'red' } }, { kind: 'cueBallPotted' }],
            penalty: 5,
            decides: true,
            inHandAnywhere: false,
            missWarning: false,
        }, choices, context);

        expect(message).toEqual({
            title: 'Foul: Ala · Ola decides',
            description: 'Hit first: blue, ball on: red, the cue ball went into a pocket.\nOla: +5 points',
        });
        expect(describeChoices(choices, context)).toEqual([
            'Ola plays: red, cue ball in hand in the D',
            'Ala plays again from this position: red',
            'Miss 1/3: the balls go back, Ala plays again',
        ]);
    });

    it('pool: the foul, the groups, the notes', () => {
        const choices = [choice({ kind: 'turn', player: 1, how: 'fromPosition' })];
        expect(describeMessage({ kind: 'poolFoul', offender: 0, foul: { kind: 'noRailAfterContact' }, decides: null, pointsLost: 1, foulsInRow: 2 }, choices, context)).toEqual({
            title: 'Foul: No ball reached a rail after the contact',
            description: 'Ala −1. Ola plays from this position. Ala has two fouls in a row',
        });
        expect(describeChoices(choices, context)).toEqual(['Play']);
        expect(describeChoice({ kind: 'group', player: 0, group: 'high' }, context)).toBe('Stripes');
        expect(describeNote({ kind: 'pocket', side: 'right' }, context)).toEqual({ text: 'Pocket:', value: 'right' });
        expect(describeMessage({ kind: 'timeUp', scores: [12, 30], winner: 1 }, [], context)).toEqual({
            title: 'Time up · 12:30',
            description: 'Ola wins the frame.',
        });
    });
});
