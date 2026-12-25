import { describe, expect, it } from 'vitest';
import { runCommand } from './connection';
import { devServerConnection } from './devServer';
import type { BridgeHot } from './devServer';

/** The WebSocket of the dev server: what the page sent, and the messages of the server given to the page */
function fakeHot() {
    const sent: { event: string; data: unknown }[] = [];
    const listeners = new Map<string, (data: unknown) => void>();
    const hot: BridgeHot = {
        send: (event, data) => sent.push({ event, data }),
        on: (event, listener) => listeners.set(event, listener),
    };
    const fromServer = (event: string, data?: unknown) => listeners.get(event)?.(data);
    return { connection: devServerConnection(hot, 'app'), sent, fromServer };
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

describe('the connection through the dev server (SNKR-63, SNKR-181)', () => {
    it('says hello under the name of the app, runs a command with its handler and answers with the id', async () => {
        const { connection, sent, fromServer } = fakeHot();
        connection.connect({ handlers: { add: (args, player) => ({ ok: true, sum: (args as { a: number; b: number }).a + (args as { a: number; b: number }).b, player }) } });

        expect(sent).toEqual([{ event: 'app:hello', data: {} }]);
        fromServer('app:cmd', { id: 7, cmd: 'add', args: { a: 2, b: 3 }, player: 1 });
        await flush();
        expect(sent.at(-1)).toEqual({ event: 'app:reply', data: { id: 7, result: { ok: true, sum: 5, player: 1 } } });
    });

    it('sends the events of the app, and a failing handler answers with the error', async () => {
        const { connection, sent, fromServer } = fakeHot();
        let tell: (event: Record<string, unknown>) => void = () => undefined;
        connection.connect({ handlers: { broken: () => { throw new Error('no'); } }, subscribe: listener => tell = listener });

        tell({ type: 'turn' });
        expect(sent.at(-1)).toEqual({ event: 'app:event', data: { type: 'turn' } });
        fromServer('app:cmd', { id: 1, cmd: 'broken' });
        await flush();
        expect(sent.at(-1)).toEqual({ event: 'app:reply', data: { id: 1, result: { ok: false, error: 'Error: no' } } });
    });

    it('names the commands there are for an unknown one, also one named as a property of every object', async () => {
        const handlers = { getState: () => ({ ok: true }), shoot: () => ({ ok: true }) };

        expect(await runCommand(handlers, { cmd: 'fly' })).toEqual({ ok: false, error: 'unknown command fly: getState, shoot' });
        expect(await runCommand(handlers, { cmd: 'toString' })).toMatchObject({ ok: false });
    });

    it('tells who waits for the events, as the dev server says (SNKR-102)', () => {
        const { connection, fromServer } = fakeHot();
        const told: string[][] = [];
        connection.connect({ handlers: {}, onClients: clients => told.push(clients) });

        fromServer('app:clients', { clients: ['1', 'commentator'] });
        fromServer('app:clients', {});
        expect(told).toEqual([['1', 'commentator'], []]);
    });

    it('tells the page that another one gets the commands now', () => {
        const { connection, fromServer } = fakeHot();
        let inactive = 0;
        connection.connect({ handlers: {}, onInactive: () => inactive++ });

        fromServer('app:inactive');
        expect(inactive).toBe(1);
    });
});
