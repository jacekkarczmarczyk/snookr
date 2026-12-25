import { isTauri } from '@tauri-apps/api/core';
import type { BridgeHandler, PageConnection } from '../bridge/connection';
import { devServerConnection } from '../bridge/devServer';
import { ClaudeMatch } from './app/ClaudeMatch';
import { appSettings } from '../desktop/appSettings';
import { commentatorInstructions } from '../commentary/commentatorInstructions';
import { castNow } from '../commentary/commentatorSettings';
import { desktopHost } from '../desktop/desktopHost';
import { offersInWorker } from './app/findOffers';
import { commentatorStatus, dropWaitingCommentary } from '../commentary/commentatorVoice';
import type { ReplayOptions } from '../replay/recordReplay';
import type { PlayerApi } from './PlayerApi';

/**
 * The commands given from outside of the page as the calls of the API; the API checks the arguments.
 */
export function bridgeCommands(api: PlayerApi): Record<string, BridgeHandler> {
    const data = (args: unknown) => (args ?? {}) as never;
    return {
        getState: () => ({ ok: true, state: api.getState() }),
        describe: () => api.describe(),
        eventsSince: args => ({ ok: true, events: api.eventsSince(Number((args as { seq?: number } | undefined)?.seq ?? 0)) }),
        placeCueBall: (args, player) => api.placeCueBall(data(args), player),
        call: (args, player) => api.call(data(args), player),
        callSafety: (_args, player) => api.callSafety(player),
        callPushOut: (_args, player) => api.callPushOut(player),
        aim: (args, player) => api.aim(data(args), player),
        consider: (args, player) => api.consider((args as { shots?: never } | undefined)?.shots ?? data(args), player),
        shoot: (args, player) => api.shoot(data(args), player),
        simulate: (args, player) => api.simulate((args as { shots?: never } | undefined)?.shots ?? data(args), player),
        choose: (args, player) => api.choose(Number((args as { index?: number } | undefined)?.index), player),
        extendShotClock: (_args, player) => api.extendShotClock(player),
        concede: (_args, player) => api.concede(player),
        say: (args, player) => {
            // what the voice said and kept waiting when these words came (SNKR-84): read before the words are spoken
            const voice = commentatorStatus();
            const said = api.say(data(args), player);
            if (!said.ok || said.message.kind !== 'commentary') {
                return said;
            }
            return { ok: true, drawn: said.message.drawings?.length ?? 0, ...(said.notes ? { notes: said.notes } : {}), voice };
        },
        voice: args => {
            const dropped = (args as { drop?: boolean } | undefined)?.drop ? dropWaitingCommentary() : null;
            return { ok: true, voice: commentatorStatus(), ...(dropped === null ? {} : { dropped }) };
        },
        messages: () => ({ ok: true, messages: api.getMessages() }),
        records: () => api.records(),
        record: args => api.record(String((args as { id?: string } | undefined)?.id ?? '')),
        setUp: args => api.setUp(data(args)),
        restoreRecord: args => {
            const { id, n } = (args ?? {}) as { id?: string; n?: number };
            return api.restoreRecord(String(id ?? ''), Number(n));
        },
        replay: args => {
            const { id, record, ...options } = (args ?? {}) as { id?: string; record?: unknown } & ReplayOptions;
            return api.openReplay(id !== undefined ? { id: String(id) } : { record }, options);
        },
        replayControl: args => api.replayControl(String((args as { action?: string } | undefined)?.action ?? 'status') as never),
    };
}

/**
 * How Claude is connected with this page (SNKR-181): the desktop app runs it (SNKR-182), else through the dev server
 * (vite/claudeBridge.ts, the name snookr); null: not at all, the game is for people only.
 *
 * @param isCommentatorOn reactive: the commentator turned off in the sound of the game has no session
 */
export function findConnection(isCommentatorOn: () => boolean): PageConnection | null {
    if (isTauri()) {
        return new ClaudeMatch(desktopHost(), offersInWorker(), () => ({ ...appSettings, commentatorInstructions: commentatorInstructions(castNow()) }), isCommentatorOn);
    }
    return import.meta.hot ? devServerConnection(import.meta.hot, 'snookr') : null;
}

/** Connects the game: the commands from outside are run, the events of the game are told */
export function connectGame(api: PlayerApi, connection: PageConnection): void {
    const own = connection.runsClaude
        ? { trouble: { players: [null, null] as [string | null, string | null], commentator: null as string | null }, retry: () => connection.retry?.() }
        : undefined;
    connection.connect({
        onTrouble: (client, trouble) => {
            if (own && client === 'commentator') {
                own.trouble.commentator = trouble;
            } else if (own) {
                own.trouble.players[Number(client)] = trouble;
            }
        },
        handlers: bridgeCommands(api),
        subscribe: listener => api.on(event => listener(event as unknown as Record<string, unknown>)),
        onInactive: () => console.warn('Snookr: another page of the game gets the commands of the bridge now'),
        // scripts/claude.mjs says who waits: the player (watch, wait-turn) or the commentator (commentate), SNKR-102
        onClients: clients => api.setConnection({
            players: [clients.includes('0'), clients.includes('1')],
            commentator: clients.includes('commentator'),
            // told anew after every trouble, so that the page sees it
            ...(own ? { own: { ...own, trouble: { ...own.trouble, players: [...own.trouble.players] } } } : {}),
        }),
    });
}
