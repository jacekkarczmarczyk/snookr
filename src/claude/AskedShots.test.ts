// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import type { ClaudeHost, SessionOptions } from '../desktop/host';
import type { AskedShot, GameState } from '../match/gameState';
import { setLocale } from '../texts/i18n';
import { TrainingClaude } from './app/TrainingClaude';
import { AskedShots } from './AskedShots';
import type { AskedClaude } from './AskedShots';
import type { AskedOfClaude, FoundForClaude, TrainingApi, TrainingApiHost } from './TrainingApi';

const FOUND: FoundForClaude = {
    aimAt: { x: 20, y: 30 }, power: 30, spin: { forward: 0, side: 0 }, ease: 0.7, course: [], potted: ['7'], balls: [{ ball: 'white', x: 10, y: 10 }],
    events: [{ type: 'cushion', ball: 'white', side: 'y1' }, { type: 'hit', balls: ['white', '7'] }, { type: 'cushion', ball: '7', side: 'x0' }, { type: 'hit', balls: ['7', '5'] }, { type: 'cushion', ball: '7', side: 'x0' }, { type: 'pot', ball: '7', pocket: 'lb' }],
};
const POCKET = { id: 3, x: 3, y: 3, along: 'left', across: 'bottom' };
const settled = () => new Promise(resolve => setTimeout(resolve, 0));

function training(claude: ((api: TrainingApi) => AskedClaude) | null = null) {
    const gameState = reactive({ training: { asked: null, said: null, claudeListens: false } }) as unknown as GameState;
    const state = () => gameState.training!;
    const asked: AskedOfClaude = { ball: null, pocket: null, through: [], note: null };
    const own = {
        takeAsked: vi.fn((byGame: boolean) => {
            state().asked!.stage = 'taken';
            state().asked!.byGame = byGame;
        }),
        ask: vi.fn(() => state().asked = null),
        tell: vi.fn((text: string, refused = false) => state().said = { text, refused }),
    };
    const api = {
        askedNow: () => ({ ...asked }),
        getState: () => ({ ok: true, state: {} }),
        search: vi.fn(async () => ({ ok: true, shots: [FOUND] })),
        simulate: vi.fn(() => ({ ok: true, results: [FOUND], truncated: false })),
        // the asking ends with the strike
        shoot: vi.fn(async () => {
            state().asked = null;
            return { ok: true, ...FOUND };
        }),
    };
    new AskedShots({ getGameState: () => gameState, training: own } as unknown as TrainingApiHost, api as unknown as TrainingApi, claude && claude(api as unknown as TrainingApi));
    const send = async (what: Partial<AskedOfClaude>) => {
        Object.assign(asked, { ball: null, pocket: null, through: [], note: null }, what);
        state().asked = { stage: 'pointing' } as AskedShot;
        state().asked!.stage = 'sent';
        await settled();
    };
    return { state, own, api, send };
}

beforeEach(() => setLocale('pl'));

describe('who plays the shot asked for (SNKR-237)', () => {
    it('a ball and a pocket pointed at: the game itself, and it tells how', async () => {
        const claude = { play: vi.fn(), stop: vi.fn() };
        const { state, api, own, send } = training(() => claude);
        state().claudeListens = true;
        await send({ ball: '7', pocket: POCKET, through: ['5'] });
        expect(own.takeAsked).toHaveBeenCalledWith(true);
        expect(api.search).toHaveBeenCalledWith({ ball: '7', pocket: 'lb', through: ['5'] }, expect.any(AbortSignal));
        expect(api.shoot).toHaveBeenCalledWith(FOUND);
        expect(claude.play).not.toHaveBeenCalled();
        expect(state().said).toEqual({ text: 'Biała od prawej bandy, 7 od dolnej bandy, z pocałunkiem (5), do lewej dolnej', refused: false });
    });

    it('no such shot: nothing is played, the table is the user\'s again', async () => {
        const { state, api, send } = training();
        api.search.mockResolvedValueOnce({ ok: true, shots: [] });
        await send({ ball: 'r5', pocket: POCKET });
        expect(api.shoot).not.toHaveBeenCalled();
        expect(state().asked).toBeNull();
        expect(state().said).toEqual({ text: 'Nie znalazłem uderzenia, po którym czerwona wpada do lewej dolnej', refused: true });
    });

    it('given up during the search: nothing is played nor said', async () => {
        const { state, api, own, send } = training();
        api.search.mockImplementationOnce(async () => {
            own.ask();
            return { ok: true, shots: [FOUND] };
        });
        await send({ ball: '7' });
        expect(api.shoot).not.toHaveBeenCalled();
        expect(state().said).toBeNull();
    });

    it('with words, or nothing pointed at: Claude that waits, else the one of the game, else nobody', async () => {
        const claude = { play: vi.fn(async () => ({ text: 'Zagrane', played: true })), stop: vi.fn() };
        const { state, own, send } = training(() => claude);
        state().claudeListens = true;
        await send({ ball: '7', note: 'mocno' });
        expect(claude.play).not.toHaveBeenCalled();
        expect(state().asked!.stage).toBe('sent');
        state().claudeListens = false;
        await send({});
        expect(own.takeAsked).toHaveBeenLastCalledWith(false);
        expect(claude.play).toHaveBeenCalledOnce();
        expect(state().said).toEqual({ text: 'Zagrane', refused: false });

        const nobody = training();
        await nobody.send({ note: 'mocno' });
        expect(nobody.state().asked!.stage).toBe('sent');
    });
});

describe('Claude run by the game for the training (SNKR-237)', () => {
    function claude() {
        const sessions: { options: SessionOptions; sent: string[]; stop: ReturnType<typeof vi.fn> }[] = [];
        const host: ClaudeHost = {
            start: async options => {
                const session = { options, sent: [] as string[], stop: vi.fn() };
                sessions.push(session);
                return { send: message => session.sent.push(message), stop: session.stop };
            },
        };
        return { sessions, host, ...training(api => new TrainingClaude(host, api, () => 'haiku')) };
    }

    it('is told the table, the words and the shots found; searches, plays once and says a word', async () => {
        const { sessions, api, state, send } = claude();
        await send({ ball: '7', pocket: POCKET, note: 'podwójny kick' });
        const [{ options, sent }] = sessions;
        expect(options.model).toBe('haiku');
        expect(options.instructions).toContain('Polish');
        expect(sent[0]).toContain('pot: 7\npocket: lb\nThe player wrote: "podwójny kick"');
        expect(sent[0]).toContain('found 1: power 30');

        expect(await options.onTool('search', { ball: '7', kick: 2 })).toEqual({ text: expect.stringContaining('found 2:') });
        expect(api.search).toHaveBeenLastCalledWith({ ball: '7', kick: 2 }, expect.any(AbortSignal));
        expect(await options.onTool('play', { found: 9 })).toMatchObject({ failed: true });
        expect(await options.onTool('play', { found: 2 })).toEqual({ text: expect.stringContaining('Played: white cushion y1, hit white-7') });
        expect(await options.onTool('play', { found: 1 })).toMatchObject({ failed: true });
        expect(api.shoot).toHaveBeenCalledOnce();
        options.onAnswer({ text: ' 7 podwójnym kickiem. ', error: null });
        await settled();
        expect(state().said).toEqual({ text: '7 podwójnym kickiem.', refused: false });

        // the next one in the same session
        await send({});
        expect(sessions).toHaveLength(1);
        expect(sent[1]).toContain('choose the shot');
    });

    it('cannot be played: the words say why, the table is the user\'s again', async () => {
        const { sessions, state, send } = claude();
        await send({ note: 'potrójny kick' });
        sessions[0].options.onAnswer({ text: 'Nie da się.', error: null });
        await settled();
        expect(state()).toMatchObject({ asked: null, said: { text: 'Nie da się.', refused: true } });
    });

    it('given up: the session ends, the next shot has a new one; a trouble is told', async () => {
        const { sessions, own, state, api, send } = claude();
        await send({ note: 'mocno' });
        own.ask();
        await settled();
        expect(sessions[0].stop).toHaveBeenCalled();
        expect(state().said).toBeNull();
        expect(await sessions[0].options.onTool('play', { found: 1 })).toMatchObject({ failed: true });
        expect(api.shoot).not.toHaveBeenCalled();

        await send({ note: 'mocno' });
        expect(sessions).toHaveLength(2);
        sessions[1].options.onExit('Claude Code: not logged in');
        await settled();
        expect(state()).toMatchObject({ asked: null, said: { text: 'Claude Code: not logged in', refused: true } });
    });
});
