/**
 * How the page is connected with those who act from outside of it (Claude), SNKR-181. The page gives its commands and
 * its events and is told who is there; what is between them (the dev server, the desktop app, some day the network) it
 * does not know. Knows no app (SNKR-63).
 */

export interface BridgeCommand {
    cmd: string;
    args?: unknown;
    player?: number;
}

/** A command of the app: the arguments come from outside, the handler checks them */
export type BridgeHandler = (args: unknown, player: number | undefined) => unknown;

/** The page as a connection sees it */
export interface ConnectedPage {
    handlers: Readonly<Record<string, BridgeHandler>>;
    /** Every event of the app is told to the listener */
    subscribe?: (listener: (event: Record<string, unknown>) => void) => void;
    /** Told when another page of the app gets the commands now */
    onInactive?: () => void;
    /** Told who waits for the events of the app (e.g. the players outside of the page), at the start and on a change */
    onClients?: (clients: string[]) => void;
    /** Told why a client the connection runs by itself cannot act, in words for the people; null: it can again */
    onTrouble?: (client: string, trouble: string | null) => void;
}

export interface PageConnection {
    connect(page: ConnectedPage): void;
    /** The connection runs those who act by itself; else somebody has to start them */
    readonly runsClaude?: boolean;
    /** Those in trouble try once more */
    retry?(): void;
}

/**
 * The command as the call of its handler; an unknown command says which there are.
 */
export async function runCommand(handlers: Readonly<Record<string, BridgeHandler>>, { cmd, args, player }: BridgeCommand): Promise<unknown> {
    if (!Object.hasOwn(handlers, cmd)) {
        return { ok: false, error: `unknown command ${cmd}: ${Object.keys(handlers).join(', ')}` };
    }
    return handlers[cmd](args, player);
}
