import { describe, expect, it, vi } from 'vitest';
import type { GameRecord } from '../match/gameRecord';
import type { ScriptShot } from './matchScript';
import type { ClaudeHost, SessionOptions } from '../desktop/host';
import { readCues, writeCommentary } from './replayCommentary';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const shot = (n: number): ScriptShot => ({ n, before: `table ${n}`, after: `outcome ${n}`, short: `short ${n}`, pots: n === 2 ? [{ name: 'r3', t: 1.4 }, { name: 'black', t: 2.6 }] : [] });
const SHOTS = Array.from({ length: 12 }, (_, i) => shot(i + 1));
const RECORD = {
    id: '1', started: '', game: 'regular', rules: '', names: ['Ann', 'Bob'],
    entries: [{ n: 1, before: { game: '9ball', rules: 'box', table: '9', reds: 0, raceTo: 4, frames: [3, 1] }, shot: {}, result: { winner: 0 } }],
} as unknown as GameRecord;

/** A commentator that answers every message with a line about each shot in it */
function commentator(answer = (n: number) => `${n} before: words ${n}`) {
    const told: string[] = [];
    let options: SessionOptions | null = null;
    const session = { stopped: false };
    const host: ClaudeHost = {
        start: given => {
            options = given;
            return Promise.resolve({
                send: message => {
                    told.push(message);
                    const numbers = [...message.matchAll(/^#(\d+) before/gm)].map(([, n]) => Number(n));
                    queueMicrotask(() => given.onAnswer({ text: numbers.map(answer).join('\n'), error: null }));
                },
                stop: () => session.stopped = true,
            });
        },
    };
    return { host, told, session, instructions: () => options!.instructions };
}

describe('the commentary for a replay (SNKR-185)', () => {
    it('reads the words with their moments; a ball drops by its time, other lines and shots are left out', () => {
        const answer = ['Oto komentarz:', '1 before: [r3>lt] Do rogu: spokojnie.', '#2 pot black: Jest!', '2 pot r3: I czerwona.', '2 rest: Pięknie', '9 pot 5: nie ma takiej', '40 rest: nie ma takiego', '- 3 contact: Trafił.'].join('\n');
        expect(readCues(answer, SHOTS)).toEqual([
            { n: 1, at: 'before', text: '[r3>lt] Do rogu: spokojnie.' },
            { n: 2, at: 'time', t: 2.6, text: 'Jest!' },
            { n: 2, at: 'time', t: 1.4, text: 'I czerwona.' },
            { n: 2, at: 'rest', text: 'Pięknie' },
            { n: 3, at: 'contact', text: 'Trafił.' },
        ]);
        // two of them, one answering in a line of its own (SNKR-173)
        expect(readCues('1 rest: 1: Proszę bardzo.\n2: Mówiłam.\n2 before: 2: Czarna.', SHOTS)).toEqual([
            { n: 1, at: 'rest', text: '1: Proszę bardzo. 2: Mówiłam.' },
            { n: 2, at: 'before', text: '2: Czarna.' },
        ]);
    });

    it('writes all the shots part by part and says how far it is', async () => {
        const { host, session, told } = commentator();
        const progress: number[] = [];
        const { cues, by } = await writeCommentary({ record: RECORD, shots: SHOTS, kind: 'knowing', host, model: 'sonnet', onProgress: shots => progress.push(shots) });
        expect(cues.map(({ n }) => n)).toEqual(SHOTS.map(({ n }) => n));
        expect(by).toHaveLength(1);
        expect(progress).toEqual([10, 12]);
        expect(told[0]).toContain('RESULT: Ann 4 – 1 Bob');
        expect(told[0]).toContain('#12 short 12');
        expect(session.stopped).toBe(true);
    });

    it('does not tell the result, nor the shots that follow, to the one who is not to know it', async () => {
        const { host, told, instructions } = commentator();
        await writeCommentary({ record: RECORD, shots: SHOTS, kind: 'guessing', host, model: 'sonnet' });
        expect(told).toHaveLength(3);
        expect(told.join('\n')).not.toMatch(/RESULT|WHOLE MATCH|short/);
        expect(told[0]).not.toMatch(/#6|last shots/);
        expect(instructions()).toContain('nie znasz wyniku');
        // the rules of the game played, and how the match is set up (SNKR-213)
        expect(instructions()).toContain('# Zasady: 9-ball');
        expect(instructions()).toContain('the break from the break box only');
    });

    it('ends with the trouble of the session, with an answer that cannot be read, and when the player gives up', async () => {
        const base = { record: RECORD, shots: SHOTS, kind: 'asLive', model: 'sonnet' } as const;
        await expect(writeCommentary({ ...base, host: commentator(() => 'Hm.').host })).rejects.toThrow('nothing that can be read');

        const broken: ClaudeHost = { start: ({ onAnswer }) => Promise.resolve({ send: () => onAnswer({ text: '', error: 'the limit is reached' }), stop: () => undefined }) };
        await expect(writeCommentary({ ...base, host: broken })).rejects.toThrow('the limit is reached');

        const abort = new AbortController();
        const stop = vi.fn();
        const silent: ClaudeHost = { start: () => Promise.resolve({ send: () => abort.abort(), stop }) };
        await expect(writeCommentary({ ...base, host: silent, signal: abort.signal })).rejects.toThrow('stopped');
        expect(stop).toHaveBeenCalled();
    });
});
