import { describe, expect, it, vi } from 'vitest';
import { devTrainingLink, TRAINING_CLAUDE_STORAGE_KEY, trainingConnection } from './trainingConnection';
import type { TrainingLink } from './trainingConnection';

function connect(saved: string | null = null) {
    const listeners = new Map<string, (data: unknown) => void>();
    const send = vi.fn();
    const setItem = vi.fn();
    const link = devTrainingLink({ send, on: (event, listener) => void listeners.set(event, listener) });
    const connection = trainingConnection(link, { getState: () => ({ ok: true }) }, { getItem: () => saved, setItem });
    const ask = async (id: number) => {
        listeners.get('snookr-training:cmd')!({ id, cmd: 'getState' });
        await vi.waitFor(() => expect(send.mock.lastCall![1]).toMatchObject({ id }));
        return send.mock.lastCall;
    };
    return { connection, listeners, send, setItem, ask };
}

describe('Claude at the training (SNKR-233)', () => {
    it('does nothing till the user turns it on, and is turned on as it was left', async () => {
        const { connection, listeners, send, setItem, ask } = connect();
        expect(connection.state.on).toBe(false);
        expect(send).not.toHaveBeenCalled();
        expect(listeners.size).toBe(0);

        connection.turn(true);
        expect(send).toHaveBeenLastCalledWith('snookr-training:hello', {});
        expect(setItem).toHaveBeenLastCalledWith(TRAINING_CLAUDE_STORAGE_KEY, '1');
        expect(await ask(1)).toEqual(['snookr-training:reply', { id: 1, result: { ok: true } }]);

        connection.turn(false);
        expect(await ask(2)).toEqual(['snookr-training:reply', { id: 2, result: { ok: false, error: expect.stringContaining('off') } }]);

        expect(connect('1').send).toHaveBeenCalledWith('snookr-training:hello', {});
    });

    it('goes off when another page has turned it on', () => {
        const { connection, listeners } = connect('1');
        listeners.get('snookr-training:inactive')!(undefined);
        expect(connection.state.on).toBe(false);
    });

    it('goes off when it cannot be connected; is closed with the button', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const link = { open: vi.fn<TrainingLink['open']>().mockRejectedValueOnce(new Error('no address')).mockResolvedValue(undefined), close: vi.fn<TrainingLink['close']>().mockResolvedValue(undefined) };
        const connection = trainingConnection(link, {}, { getItem: () => null, setItem: () => undefined });
        connection.turn(true);
        await vi.waitFor(() => expect(connection.state.on).toBe(false));
        expect(warn).toHaveBeenCalledOnce();
        warn.mockRestore();

        connection.turn(true);
        connection.turn(false);
        expect(link.close).toHaveBeenCalledOnce();
    });
});
