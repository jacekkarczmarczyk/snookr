import { runCommand } from './connection';
import type { BridgeCommand, PageConnection } from './connection';

/** The part of import.meta.hot the connection uses */
export interface BridgeHot {
    send(event: string, data?: unknown): void;
    on(event: string, listener: (data: unknown) => void): void;
}

/**
 * The connection through the bridge of the dev server (vite/claudeBridge.ts with the same name, SNKR-63): the commands
 * come through its WebSocket, the events go back (the bridge numbers them).
 *
 * @param hot import.meta.hot of the page
 * @param name the name of the app, as in the plugin of the dev server
 */
export function devServerConnection(hot: BridgeHot, name: string): PageConnection {
    return {
        connect({ handlers, subscribe, onInactive, onClients }) {
            // the answer to the hello says who is connected
            hot.on(`${name}:clients`, data => {
                const clients = (data as { clients?: unknown } | undefined)?.clients;
                onClients?.(Array.isArray(clients) ? clients.map(String) : []);
            });
            hot.send(`${name}:hello`, {});
            subscribe?.(event => hot.send(`${name}:event`, event));
            hot.on(`${name}:cmd`, data => {
                // sent by the plugin of the dev server
                const command = data as BridgeCommand & { id: number };
                void runCommand(handlers, command).then(
                    result => hot.send(`${name}:reply`, { id: command.id, result }),
                    (error: unknown) => hot.send(`${name}:reply`, { id: command.id, result: { ok: false, error: String(error) } }),
                );
            });
            hot.on(`${name}:inactive`, () => onInactive?.());
        },
    };
}
