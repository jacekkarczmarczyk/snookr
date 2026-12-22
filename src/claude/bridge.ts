import { commentatorStatus, dropWaitingCommentary } from './commentatorVoice';
import type { SnookrPlayerApi } from './SnookrPlayerApi';
import type { ApiResult } from './types';

interface BridgeCommand {
    id: number;
    cmd: string;
    args?: unknown;
    player?: number;
}

/**
 * The page side of the bridge of the dev server (vite/claudeBridge.ts): runs the commands that come through the
 * WebSocket of the dev server and sends the events of the game back.
 */
export function connectBridge(api: SnookrPlayerApi): void {
    const hot = import.meta.hot;
    if (!hot) {
        return;
    }
    hot.send('snookr:hello', {});
    api.on(event => hot.send('snookr:event', event));
    hot.on('snookr:cmd', (command: BridgeCommand) => {
        void run(api, command).then(
            result => hot.send('snookr:reply', { id: command.id, result }),
            (error: unknown) => hot.send('snookr:reply', { id: command.id, result: { ok: false, error: String(error) } }),
        );
    });
    hot.on('snookr:inactive', () => console.warn('Snookr: another page of the game gets the commands of the bridge now'));
}

/**
 * The command of the bridge as the call of the API.
 */
async function run(api: SnookrPlayerApi, { cmd, args, player }: BridgeCommand): Promise<ApiResult<Record<string, unknown>>> {
    // the arguments come from outside: the API checks them
    const data = (args ?? {}) as never;
    switch (cmd) {
        case 'getState':
            return { ok: true, state: api.getState() };
        case 'eventsSince':
            return { ok: true, events: api.eventsSince(Number((args as { seq?: number } | undefined)?.seq ?? 0)) };
        case 'placeCueBall':
            return api.placeCueBall(data, player);
        case 'call':
            return api.call(data, player);
        case 'callSafety':
            return api.callSafety(player);
        case 'callPushOut':
            return api.callPushOut(player);
        case 'aim':
            return api.aim(data, player);
        case 'shoot':
            return api.shoot(data, player);
        case 'choose':
            return api.choose(Number((args as { index?: number } | undefined)?.index), player);
        case 'simulate':
            return api.simulate((args as { shots?: never } | undefined)?.shots ?? data, player);
        case 'extendShotClock':
            return api.extendShotClock(player);
        case 'concede':
            return api.concede(player);
        case 'say': {
            // what the voice said and kept waiting when these words came (SNKR-84): read before the words are spoken
            const voice = commentatorStatus();
            const said = api.say(data, player);
            return said.ok && said.message.kind === 'commentary' ? { ...said, voice } : said;
        }
        case 'voice': {
            const dropped = (args as { drop?: boolean } | undefined)?.drop ? dropWaitingCommentary() : null;
            return { ok: true, voice: commentatorStatus(), ...(dropped === null ? {} : { dropped }) };
        }
        case 'messages':
            return { ok: true, messages: api.getMessages() };
        case 'records':
            return api.records();
        case 'record':
            return api.record(String((args as { id?: string } | undefined)?.id ?? ''));
        case 'setUp':
            return api.setUp(data);
        case 'restoreRecord': {
            const { id, n } = (args ?? {}) as { id?: string; n?: number };
            return api.restoreRecord(String(id ?? ''), Number(n));
        }
        default:
            return { ok: false, error: `unknown command ${cmd}: getState, placeCueBall, call, callSafety, callPushOut, aim, shoot, simulate, choose, extendShotClock, concede, say, voice, messages, records, record, setUp, restoreRecord` };
    }
}
