/**
 * The page side of the bridge of the dev server (vite/claudeBridge.ts with the same name, SNKR-63: it knows no app):
 * runs the commands that come through the WebSocket of the dev server with the handlers of the app and sends the
 * events of the app back.
 */

export interface BridgeCommand {
    id: number;
    cmd: string;
    args?: unknown;
    player?: number;
}

/** A command of the app: the arguments come from outside, the handler checks them */
export type BridgeHandler = (args: unknown, player: number | undefined) => unknown;

/** The part of import.meta.hot the bridge uses */
export interface BridgeHot {
    send(event: string, data?: unknown): void;
    on(event: string, listener: (data: unknown) => void): void;
}

export interface BridgeOptions {
    /** The name of the app, as in the plugin of the dev server */
    name: string;
    handlers: Readonly<Record<string, BridgeHandler>>;
    /** Every event of the app is told to the listener (the bridge numbers them) */
    subscribe?: (listener: (event: Record<string, unknown>) => void) => void;
    /** Told when another page of the app gets the commands now */
    onInactive?: () => void;
    /** Told who waits for the events of the app (e.g. the players outside of the page), at the start and on a change */
    onClients?: (clients: string[]) => void;
}

/**
 * Connects the page to the bridge; nothing without the dev server.
 *
 * @param hot import.meta.hot of the page (left out in the build)
 */
export function connectBridge(hot: BridgeHot | undefined, { name, handlers, subscribe, onInactive, onClients }: BridgeOptions): void {
    if (!hot) {
        return;
    }
    // the answer to the hello says who is connected
    hot.on(`${name}:clients`, data => {
        const clients = (data as { clients?: unknown } | undefined)?.clients;
        onClients?.(Array.isArray(clients) ? clients.map(String) : []);
    });
    hot.send(`${name}:hello`, {});
    subscribe?.(event => hot.send(`${name}:event`, event));
    hot.on(`${name}:cmd`, data => {
        // sent by the plugin of the dev server
        const command = data as BridgeCommand;
        void runCommand(handlers, command).then(
            result => hot.send(`${name}:reply`, { id: command.id, result }),
            (error: unknown) => hot.send(`${name}:reply`, { id: command.id, result: { ok: false, error: String(error) } }),
        );
    });
    hot.on(`${name}:inactive`, () => onInactive?.());
}

/**
 * The command as the call of its handler; an unknown command says which there are.
 */
export async function runCommand(handlers: Readonly<Record<string, BridgeHandler>>, { cmd, args, player }: Pick<BridgeCommand, 'cmd' | 'args' | 'player'>): Promise<unknown> {
    if (!Object.hasOwn(handlers, cmd)) {
        return { ok: false, error: `unknown command ${cmd}: ${Object.keys(handlers).join(', ')}` };
    }
    return handlers[cmd](args, player);
}
