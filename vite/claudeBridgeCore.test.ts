import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClaudeBridgeCore } from './claudeBridgeCore';
import type { BridgeCommand } from './claudeBridgeCore';

afterEach(() => {
    vi.useRealTimers();
});

describe('the bridge to the page of the game', () => {
    it('gives the answer of the page to the command it belongs to', async () => {
        const core = new ClaudeBridgeCore();
        const sent: BridgeCommand[] = [];
        const send = (command: BridgeCommand): boolean => sent.push(command) > 0;

        const first = core.request(send, 'getState');
        const second = core.request(send, 'shoot', { power: 40 }, 1);
        expect(sent).toEqual([{ id: 1, cmd: 'getState', args: undefined, player: undefined }, { id: 2, cmd: 'shoot', args: { power: 40 }, player: 1 }]);

        core.reply(2, { ok: true, executed: {} });
        core.reply(1, { ok: true, state: {} });
        expect(await first).toEqual({ status: 200, body: { ok: true, state: {} } });
        expect(await second).toEqual({ status: 200, body: { ok: true, executed: {} } });
    });

    it('says when no page is open or the page does not answer', async () => {
        vi.useFakeTimers();
        const core = new ClaudeBridgeCore(5000);

        expect(await core.request(() => false, 'getState')).toMatchObject({ status: 503 });

        const late = core.request(() => true, 'getState');
        vi.advanceTimersByTime(5000);
        expect(await late).toMatchObject({ status: 504 });

        // a shot answers when the cue strikes, after the tries of the cue and the feathering
        let shot: unknown = null;
        void core.request(() => true, 'shoot').then(answer => shot = answer);
        await vi.advanceTimersByTimeAsync(10000);
        expect(shot).toBeNull();
        await vi.advanceTimersByTimeAsync(20000);
        expect(shot).toMatchObject({ status: 504 });
        // an answer after the time is ignored
        core.reply(2, { ok: true });
    });

    it('numbers the events itself and keeps the last ones', () => {
        const core = new ClaudeBridgeCore(5000, 2);
        core.event({ type: 'turn', seq: 7 });
        core.event({ type: 'question', seq: 1 });
        core.event({ type: 'turn', seq: 2 });

        expect(core.eventsSince(0)).toEqual([{ type: 'question', seq: 2 }, { type: 'turn', seq: 3 }]);
        expect(core.eventsSince(2)).toEqual([{ type: 'turn', seq: 3 }]);
        expect(core.lastSeq()).toBe(3);
    });

    it('waits for the next event, or gives nothing after the time', async () => {
        vi.useFakeTimers();
        const core = new ClaudeBridgeCore();

        const next = core.waitForEvents(0, 10000);
        core.event({ type: 'turn' });
        expect(await next).toEqual([{ type: 'turn', seq: 1 }]);

        const none = core.waitForEvents(1, 10000);
        vi.advanceTimersByTime(10000);
        expect(await none).toEqual([]);
    });
});
