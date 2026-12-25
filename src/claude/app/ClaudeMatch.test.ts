// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import type { Offers } from '../../../scripts/claudeOffers.mjs';
import type { ApiEvent, ApiEventWithSeq, ApiState } from '../../api/types';
import { ClaudeMatch } from './ClaudeMatch';
import { GamePlayer } from './GamePlayer';
import { describeTurn, optionsOf } from './turnText';
import type { ClaudeHost, SessionOptions } from '../../desktop/host';

const POT = { ball: 1, number: 9, pocket: 0, pocketName: 'left-top', aim: { x: 20, y: 20 }, power: 12, cut: 10, chance: 0.9 };
const OFFERS: Offers = { pots: [POT], routes: [], choice: POT, last: false, hit: null, considered: [{ aimAt: { x: 20, y: 20 }, power: 12 }] };

function pocket(id: number, along: 'left' | 'middle' | 'right', across: 'top' | 'bottom') {
    return { id, x: 1, y: 1, radius: 2, along, across };
}

/** 9-ball: Claude is the player 1 */
function table(): ApiState {
    const player = (name: string, level: 'club' | null) => ({ name, score: 0, break: 0, frames: 0, level, claude: null });
    return {
        game: { name: '9ball', rules: '', reds: 0, table: '9' },
        table: {
            width: 60, length: 110, pockets: [pocket(0, 'left', 'top'), pocket(1, 'right', 'top')], cushions: [], d: null, rails: null,
            pool: { x0: 5, x1: 55, y0: 5, y1: 105, headStringY: 80, baulkY: null, breakBox: null, breakEnds: null, footSpot: { x: 30, y: 30 }, headSpot: { x: 30, y: 80 } },
        },
        balls: [
            { id: 0, type: 'white', number: 0, x: 30, y: 30, radius: 1, potted: false, legalFirst: false },
            { id: 1, type: 'pool', number: 9, x: 18, y: 18, radius: 1, potted: false, legalFirst: true },
        ],
        turn: { player: 1, phase: 'aiming', inHandZone: null, callOptions: { pocket: true, safety: true }, callRequired: false, pushOutAllowed: false, call: null },
        players: [player('Anna', null), player('Claude', 'club')],
        raceTo: 3, winner: null, notes: [[], []], clocks: { shot: null, frame: null }, question: null, maxShotPower: 8.5,
    };
}

/** A game that keeps what it is told to do, and a Claude that does nothing by itself */
function setUp(commentary = false, on = ref(commentary)) {
    const state = table();
    const saving = ref(true);
    const told = ref('speak');
    const commands: { cmd: string; args: unknown; player?: number }[] = [];
    const sessions: { options: SessionOptions; told: string[]; stopped: boolean }[] = [];
    const troubles: [string, string | null][] = [];
    let clients: string[] = [];
    let listener: (event: Record<string, unknown>) => void = () => undefined;
    let seq = 0;
    let refuse: string | null = null;
    const answers: Record<string, () => unknown> = {
        getState: () => ({ ok: true, state }),
        describe: () => ({ ok: true, balls: 'cue 1,1', options: [], places: {} }),
        replayControl: () => ({ ok: true, replay: null }),
        say: () => ({ ok: true, voice: { speaking: null, waiting: null } }),
    };
    const handler = (cmd: string) => (args: unknown, player?: number) => {
        if (!['getState', 'describe', 'replayControl'].includes(cmd)) {
            commands.push({ cmd, args, player });
        }
        return answers[cmd]?.() ?? { ok: true };
    };
    const host: ClaudeHost = {
        start(options) {
            if (refuse !== null) {
                return Promise.reject(new Error(refuse));
            }
            const session = { options, told: [] as string[], stopped: false };
            sessions.push(session);
            return Promise.resolve({ send: message => void session.told.push(message), stop: () => void (session.stopped = true) });
        },
    };
    const match = new ClaudeMatch(host, () => Promise.resolve(OFFERS), () => ({ player1Model: 'opus', player2Model: 'haiku', commentatorModel: 'sonnet', saveTokens: saving.value, commentatorInstructions: told.value }), () => on.value);
    match.connect({
        handlers: Object.fromEntries(['getState', 'describe', 'replayControl', 'say', 'consider', 'call', 'callSafety', 'placeCueBall', 'shoot', 'choose'].map(cmd => [cmd, handler(cmd)])),
        subscribe: each => listener = each,
        onClients: each => clients = each,
        onTrouble: (client, trouble) => troubles.push([client, trouble]),
    });
    const emit = async (event: ApiEvent): Promise<void> => {
        listener({ ...event, seq: ++seq } as ApiEventWithSeq);
        await vi.advanceTimersByTimeAsync(5);
    };
    return {
        state, commands, sessions, troubles, match, emit, answers, saving, told,
        clients: () => clients,
        refuse: (words: string | null) => refuse = words,
        turn: () => emit({ type: 'turn', player: 1, phase: 'aiming', level: 'club', planDepth: 3, simulations: 10 }),
        shot: () => emit({ type: 'shotCompleted', player: 1, executed: null, potted: [1], firstTouched: 1, points: [0, 0], foul: false, message: null, winner: null }),
    };
}

it('offers to leave a ball by the pocket after the pots, as no pot (SNKR-219)', () => {
    const hanger = { ...POT, number: 3, kind: 'hanger', gone: 12, spin: { forward: -0.7, side: 0 } };
    const offers: Offers = { ...OFFERS, hangers: [hanger] };
    expect(optionsOf(offers)).toEqual([POT, hanger]);
    expect(describeTurn(table(), 1, offers, null, { planDepth: null, simulations: null }))
        .toContain('2. no pot: the 12 of the opponent goes into left-top (pocket 0) and your 3 stays in front of it, your turn ends, aim 20,20 power 12 spin forward -0.7, chance 0.9');
});

describe('Claude run by the game', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('starts a session for the player of Claude only and tells it the turn with the options', async () => {
        const game = setUp();
        await game.turn();
        expect(game.sessions).toHaveLength(1);
        const [{ options, told }] = game.sessions;
        expect(options.model).toBe('haiku');
        expect(options.tools.map(tool => tool.name)).toEqual(['play', 'shoot', 'simulate', 'choose', 'concede']);
        expect(told).toHaveLength(1);
        expect(told[0]).toContain('YOUR TURN');
        expect(told[0]).toContain('1. 9 to left-top (pocket 0), cut 10°, aim 20,20 power 12, chance 0.9, <- recommended');
        expect(game.commands.map(({ cmd }) => cmd)).toEqual(['consider']);
    });

    it('plays an option: the call, the plan, the shot; tells what came of it once the balls stop', async () => {
        const game = setUp();
        await game.turn();
        game.commands.length = 0;
        const answer = game.sessions[0].options.onTool('play', { option: 1, spin: { forward: 0.5, side: 0 }, why: 'the nine wins' });
        await vi.advanceTimersByTimeAsync(5);
        expect(game.commands).toEqual([
            { cmd: 'call', args: { ball: 1, pocket: 0 }, player: 1 },
            { cmd: 'say', args: { kind: 'plan', text: 'the nine wins', plan: [{ ball: 1, pocket: 0, kind: 'pot' }] }, player: 1 },
            { cmd: 'shoot', args: expect.objectContaining({ aimAt: { x: 20, y: 20 }, power: 12, spin: { forward: 0.5, side: 0 } }), player: 1 },
        ]);
        await game.shot();
        game.state.turn.player = 0;
        await game.emit({ type: 'turn', player: 0, phase: 'aiming', level: null, planDepth: null, simulations: null });
        const { text, failed } = await answer;
        expect(failed).toBeUndefined();
        expect(text).toContain('your shot, potted 9');
        expect(text).toContain('Not your turn');
    });

    // WPA 1.7: a ball potted on a called safety stays down and the opponent comes to the table
    it('plays an option on a safety when the player asks for it (SNKR-166)', async () => {
        const game = setUp();
        await game.turn();
        game.commands.length = 0;
        void game.sessions[0].options.onTool('play', { option: 1, safety: true, why: 'nothing after it' });
        await vi.advanceTimersByTimeAsync(5);
        expect(game.commands.map(({ cmd }) => cmd)).toEqual(['callSafety', 'say', 'shoot']);
    });

    it('plays the option that leaves nothing on a safety by itself, unless told otherwise or played in another way (SNKR-166)', () => {
        const player = (args: object) => {
            const commands: string[] = [];
            const turn = new GamePlayer({
                player: 1, model: 'haiku', host: { start: () => Promise.reject(new Error('no session')) }, onTrouble: () => undefined,
                findOffers: () => Promise.resolve(OFFERS),
                game: ((cmd: string) => {
                    commands.push(cmd);
                    return Promise.resolve(cmd === 'getState' ? { ok: true, state: table() } : { ok: false, error: 'enough' });
                }) as never,
            });
            return (turn as unknown as { playOption(pot: object, args: object): Promise<unknown> }).playOption({ ...POT, onSafety: true }, args)
                .then(() => commands.filter(cmd => cmd.startsWith('call')));
        };
        return Promise.all([player({}), player({ safety: false }), player({ power: 30 })]).then(calls => expect(calls).toEqual([['callSafety'], ['call'], ['call']]));
    });

    it('reminds a player that ends its answer without a shot, then plays the best option for it', async () => {
        const game = setUp();
        await game.turn();
        const [{ options, told }] = game.sessions;
        for (const reminders of [2, 3]) {
            options.onAnswer({ text: 'I will play the nine.', error: null });
            await vi.advanceTimersByTimeAsync(5);
            expect(told).toHaveLength(reminders);
        }
        expect(game.commands.some(({ cmd }) => cmd === 'shoot')).toBe(false);
        options.onAnswer({ text: 'Done.', error: null });
        await vi.advanceTimersByTimeAsync(5);
        expect(game.commands.filter(({ cmd }) => cmd === 'shoot')).toHaveLength(1);
    });

    // WPA 6.5: no safety call at 10-ball, the ball and the pocket are called on each shot
    it('declares the ball and a pocket for a safety too when the players must declare and none can be called (SNKR-155)', async () => {
        const game = setUp();
        game.state.turn.callOptions = { pocket: true, safety: false };
        game.state.table!.pockets[1].x = 50;
        const calls = async () => {
            game.commands.length = 0;
            void game.sessions[0].options.onTool('shoot', { aim: { x: 20, y: 20 }, power: 12, ball: 9, safety: true });
            await vi.advanceTimersByTimeAsync(5);
            await game.shot();
            return game.commands.filter(({ cmd }) => cmd === 'call').map(({ args }) => args);
        };
        await game.turn();
        expect(await calls()).toEqual([]);
        game.state.turn.callRequired = true;
        expect(await calls()).toEqual([{ ball: 1, pocket: 0 }]);
    });

    it('waits with the shot while the players hold Claude back', async () => {
        const game = setUp();
        await game.turn();
        let held = true;
        game.answers.shoot = () => held ? { ok: false, error: 'Claude is held back: the turn is told again when it may play' } : { ok: true };
        game.state.turn.phase = 'held';
        void game.sessions[0].options.onTool('play', { option: 1 });
        await vi.advanceTimersByTimeAsync(2000);
        expect(game.commands.filter(({ cmd }) => cmd === 'shoot')).toHaveLength(1);
        held = false;
        game.state.turn.phase = 'aiming';
        await vi.advanceTimersByTimeAsync(500);
        expect(game.commands.filter(({ cmd }) => cmd === 'shoot')).toHaveLength(2);
    });

    it('says why Claude cannot play and tries again when asked', async () => {
        const game = setUp();
        game.refuse('Claude Code is not installed');
        await game.turn();
        expect(game.troubles).toEqual([['1', 'Claude Code is not installed']]);
        expect(game.clients()).toEqual(['0']);
        game.refuse(null);
        game.match.retry();
        await vi.advanceTimersByTimeAsync(5);
        expect(game.troubles.at(-1)).toEqual(['1', null]);
        expect(game.clients()).toEqual(['0', '1']);
        expect(game.sessions[0].told).toHaveLength(1);
    });

    it('stops the sessions when the match is left', async () => {
        const game = setUp(true);
        await game.turn();
        expect(game.sessions).toHaveLength(2);
        expect(game.clients()).toEqual(['0', '1', 'commentator']);
        await game.emit({ type: 'matchLeft' });
        expect(game.sessions.every(session => session.stopped)).toBe(true);
        expect(game.clients()).toEqual(['0', '1']);
    });

    it('plays every frame with a new session of the player, also when its own shot ended the frame (SNKR-194)', async () => {
        const game = setUp();
        await game.turn();
        const answer = game.sessions[0].options.onTool('play', { option: 1 });
        await vi.advanceTimersByTimeAsync(5);
        await game.shot();
        await game.emit({ type: 'frameOver', winner: 1, frames: [0, 1] });
        expect((await answer).text).toBe('The frame is over.');
        expect(game.sessions[0].stopped).toBe(true);
        await game.turn();
        expect(game.sessions).toHaveLength(2);
        expect(game.sessions[1].stopped).toBe(false);
        expect(game.sessions[1].told).toHaveLength(1);
        expect(game.sessions[1].told[0]).toContain('YOUR TURN');
    });

    it('gives the next frame to a new session of the commentator, which knows the frames and its last words (SNKR-194)', async () => {
        const game = setUp(true);
        await game.turn();
        const commentators = () => game.sessions.filter(({ options }) => options.model === 'sonnet');
        const say = async (text: string) => {
            commentators().at(-1)!.options.onAnswer({ text, error: null });
            await vi.advanceTimersByTimeAsync(5);
        };
        await say('[9] Dzień dobry.');
        await game.emit({ type: 'frameOver', winner: 1, frames: [0, 1] });
        expect(commentators()).toHaveLength(1);
        expect(commentators()[0].told.at(-1)).toContain('frameOver: Claude wins, frames 0-1');
        await say('Pierwsza partia dla Claude\'a.');
        expect(commentators()[0].stopped).toBe(true);

        await game.shot();
        expect(commentators()).toHaveLength(2);
        const [first] = commentators()[1].told;
        expect(first).toContain('no greeting');
        expect(first).toContain('frameOver: Claude wins, frames 0-1');
        expect(first).toContain('- Dzień dobry.');
        expect(first).toContain('potted 9');
    });

    it('tells every session of the commentator the rules of the game and how the match is set up (SNKR-213)', async () => {
        const game = setUp(true);
        const setup = '9-ball | the break from the break box only';
        game.answers.describe = () => ({ ok: true, balls: 'cue 1,1', options: [], places: {}, match: { rules: '9ball', setup } });
        await game.turn();
        const commentators = () => game.sessions.filter(({ options }) => options.model === 'sonnet');
        commentators()[0].options.onAnswer({ text: 'Dzień dobry.', error: null });
        await vi.advanceTimersByTimeAsync(5);
        await game.emit({ type: 'frameOver', winner: 1, frames: [0, 1] });
        commentators()[0].options.onAnswer({ text: 'Pierwsza partia.', error: null });
        await vi.advanceTimersByTimeAsync(5);
        await game.shot();
        expect(commentators()).toHaveLength(2);
        commentators().forEach(({ options }) => {
            expect(options.instructions).toMatch(/^speak\n/);
            expect(options.instructions).toContain('# Zasady: 9-ball');
            expect(options.instructions).not.toContain('# Zasady: snooker');
            expect(options.instructions).toContain(setup);
        });
    });

    it('has no session of the commentator while it is turned off, and a new one that knows the match once it is on again (SNKR-211)', async () => {
        const on = ref(true);
        const game = setUp(true, on);
        await game.turn();
        const commentators = () => game.sessions.filter(({ options }) => options.model === 'sonnet');
        commentators()[0].options.onAnswer({ text: 'Dzień dobry.', error: null });
        await vi.advanceTimersByTimeAsync(5);
        await game.shot();
        const told = commentators()[0].told.length;

        // in the middle of an answer
        on.value = false;
        await vi.advanceTimersByTimeAsync(5);
        expect(commentators()[0].stopped).toBe(true);
        commentators()[0].options.onAnswer({ text: 'Za późno.', error: null });
        await game.shot();
        await game.emit({ type: 'frameOver', winner: 1, frames: [0, 1] });
        await vi.advanceTimersByTimeAsync(120_000);
        expect(commentators()).toHaveLength(1);
        expect(commentators()[0].told).toHaveLength(told);
        expect(game.commands.filter(({ cmd }) => cmd === 'say')).toHaveLength(1);
        expect(game.troubles).toEqual([]);

        on.value = true;
        await vi.advanceTimersByTimeAsync(5);
        expect(commentators()).toHaveLength(2);
        const [first] = commentators()[1].told;
        expect(first).toContain('no greeting');
        expect(first).toContain('frameOver: Claude wins, frames 0-1');
        expect(first).toContain('- Dzień dobry.');
        expect(first).toContain('now: say in one sentence what is going on');
        expect(first).not.toContain('greet the audience');
        commentators()[1].options.onAnswer({ text: 'Gramy dalej.', error: null });
        await vi.advanceTimersByTimeAsync(5);
        await game.shot();
        expect(commentators()[1].told).toHaveLength(2);
    });

    it('starts no session of a commentator that is off when the match begins; turned on it does not greet (SNKR-211)', async () => {
        const on = ref(false);
        const game = setUp(true, on);
        await game.turn();
        await game.shot();
        expect(game.sessions.map(({ options }) => options.model)).toEqual(['haiku']);
        expect(game.clients()).toEqual(['0', '1']);
        on.value = true;
        await vi.advanceTimersByTimeAsync(5);
        expect(game.clients()).toEqual(['0', '1', 'commentator']);
        expect(game.sessions.at(-1)!.options.model).toBe('sonnet');
        expect(game.sessions.at(-1)!.told[0]).toContain('none, this is the first one');
        expect(game.sessions.at(-1)!.told[0]).not.toContain('greet the audience');
    });

    it('goes on with a new session that knows the match when others are to commentate (SNKR-173)', async () => {
        const game = setUp(true);
        await game.turn();
        const commentators = () => game.sessions.filter(({ options }) => options.model === 'sonnet');
        commentators()[0].options.onAnswer({ text: 'Dzień dobry.', error: null });
        await vi.advanceTimersByTimeAsync(5);
        game.told.value = 'speak, the two of you';
        await game.shot();
        expect(commentators()).toHaveLength(2);
        expect(commentators()[0].stopped).toBe(true);
        expect(commentators()[1].options.instructions).toBe('speak, the two of you');
        expect(commentators()[1].told[0]).toContain('no greeting');
        expect(commentators()[1].told[0]).toContain('potted 9');
    });

    it('lets the same commentator say goodbye after the last frame', async () => {
        const game = setUp(true);
        await game.turn();
        const commentators = game.sessions.filter(({ options }) => options.model === 'sonnet');
        commentators[0].options.onAnswer({ text: 'Witam.', error: null });
        await vi.advanceTimersByTimeAsync(5);
        await game.emit({ type: 'frameOver', winner: 1, frames: [0, 3] });
        await game.emit({ type: 'matchOver', winner: 1 });
        commentators[0].options.onAnswer({ text: 'Koniec partii.', error: null });
        await vi.advanceTimersByTimeAsync(5);
        expect(commentators[0].stopped).toBe(false);
        expect(commentators[0].told.at(-1)).toContain('say goodbye');
        expect(game.sessions.filter(({ options }) => options.model === 'sonnet')).toHaveLength(1);
    });

    it('wakes the commentator three times at an idle table, then not till the next shot (SNKR-125)', async () => {
        const game = setUp(true);
        await game.turn();
        const commentator = game.sessions.find(({ options }) => options.model === 'sonnet')!;
        // it answers every line it gets
        let answered = 0;
        const idle = async (seconds: number) => {
            for (let i = 0; i < seconds; i++) {
                if (commentator.told.length > answered) {
                    answered = commentator.told.length;
                    commentator.options.onAnswer({ text: 'Myśli.', error: null });
                }
                await vi.advanceTimersByTimeAsync(1000);
            }
        };
        const quiet = () => commentator.told.filter(line => line.includes('quiet: say something')).length;
        await idle(600);
        expect(quiet()).toBe(3);
        await game.shot();
        await idle(600);
        expect(quiet()).toBe(6);
        // the option turned off counts at once
        game.saving.value = false;
        await idle(600);
        expect(quiet()).toBeGreaterThan(15);
    });

    it('says the words of the commentator aloud, a dash is silence; the lines of the meantime come together', async () => {
        const game = setUp(true);
        await game.turn();
        const commentator = game.sessions.find(({ options }) => options.model === 'sonnet')!;
        expect(commentator.told).toHaveLength(1);
        await game.shot();
        await game.shot();
        expect(commentator.told).toHaveLength(1);
        commentator.options.onAnswer({ text: '[9] Dziewiątka czeka.', error: null });
        await vi.advanceTimersByTimeAsync(5);
        expect(game.commands.filter(({ cmd }) => cmd === 'say')).toEqual([{ cmd: 'say', args: { kind: 'commentary', text: '[9] Dziewiątka czeka.' }, player: undefined }]);
        expect(commentator.told).toHaveLength(2);
        expect(commentator.told[1].match(/potted 9/g)).toHaveLength(2);
        commentator.options.onAnswer({ text: '-', error: null });
        await vi.advanceTimersByTimeAsync(5);
        expect(game.commands.filter(({ cmd }) => cmd === 'say')).toHaveLength(1);
    });
});
