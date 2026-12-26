import { reactive } from 'vue';
import type { InjectionKey } from 'vue';
import { runCommand } from '../bridge/connection';
import type { BridgeCommand, BridgeHandler } from '../bridge/connection';
import type { BridgeHot } from '../bridge/devServer';

/** The name of the bridge of the training in the dev server (vite.config.ts): not the one of the matches */
export const TRAINING_BRIDGE = 'snookr-training';

export const TRAINING_CLAUDE_STORAGE_KEY = 'snookr.trainingClaude';

/** Claude sees the table of the training and plays on it (SNKR-233), only when the user lets it */
export interface TrainingConnection {
    readonly state: { readonly on: boolean };
    turn(on: boolean): void;
}

/** For the button of the training; not provided where Claude cannot be connected */
export const TRAINING_CLAUDE: InjectionKey<TrainingConnection> = Symbol('trainingClaude');

/** What carries the commands of Claude to the page: the dev server or the desktop app (desktop/trainingLink.ts) */
export interface TrainingLink {
    /**
     * The commands come to this page from now on
     *
     * @param onCommand carries the command out, never rejects
     * @param onInactive another page gets them now
     */
    open(onCommand: (command: BridgeCommand) => Promise<unknown>, onInactive: () => void): Promise<void>;
    close(): Promise<void>;
}

/** Through the bridge of the dev server; it knows of no closing: the page itself answers that Claude is turned off */
export function devTrainingLink(hot: BridgeHot): TrainingLink {
    let listening = false;
    return {
        async open(onCommand, onInactive) {
            if (!listening) {
                listening = true;
                hot.on(`${TRAINING_BRIDGE}:cmd`, data => {
                    // sent by the plugin of the dev server
                    const command = data as BridgeCommand & { id: number };
                    void onCommand(command).then(result => hot.send(`${TRAINING_BRIDGE}:reply`, { id: command.id, result }));
                });
                hot.on(`${TRAINING_BRIDGE}:inactive`, onInactive);
            }
            hot.send(`${TRAINING_BRIDGE}:hello`, {});
        },
        close: async () => undefined,
    };
}

/**
 * The training connected through the link while it is turned on, as remembered from the last time. The page that turned it
 * on last gets the commands: the one before is turned off.
 */
export function trainingConnection(link: TrainingLink, handlers: Readonly<Record<string, BridgeHandler>>, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage): TrainingConnection {
    const state = reactive({ on: storage.getItem(TRAINING_CLAUDE_STORAGE_KEY) === '1' });
    const run = async (command: BridgeCommand): Promise<unknown> => {
        if (!state.on) {
            return { ok: false, error: 'the user has turned Claude off in the training' };
        }
        return runCommand(handlers, command).catch((error: unknown) => ({ ok: false, error: String(error) }));
    };
    const change = (on: boolean): void => {
        (on ? link.open(run, () => state.on = false) : link.close()).catch((error: unknown) => {
            console.warn('Snookr: Claude at the training:', error);
            state.on = false;
        });
    };
    if (state.on) {
        change(true);
    }

    return {
        state,
        turn(on) {
            state.on = on;
            storage.setItem(TRAINING_CLAUDE_STORAGE_KEY, on ? '1' : '0');
            change(on);
        },
    };
}
