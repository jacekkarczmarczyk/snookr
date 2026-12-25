import { reactive } from 'vue';
import type { ApiDrawing, ApiMessage, ApiSay, ApiTurnToSpeak } from '../api/types';

/** How many messages the log keeps */
export const MESSAGE_LOG = 200;

export interface ClaudeMessagesState {
    /** All the messages, the newest last (at most MESSAGE_LOG) */
    log: ApiMessage[];
    /** The plan and the comment of each player now (null: none, or gone) */
    plans: [ApiMessage | null, ApiMessage | null];
    comments: [ApiMessage | null, ApiMessage | null];
    /** The last words of the commentator (SNKR-83; null: none, or gone) */
    commentary: ApiMessage | null;
}

/**
 * What Claude says while playing: the debug lines, the plans of the game and the comments. Reactive, for the plan on
 * the table and the voice of the commentator; the texts are plain text (never HTML).
 */
export class ClaudeMessages {
    readonly state: ClaudeMessagesState = reactive({ log: [], plans: [null, null], comments: [null, null], commentary: null });
    private next = 0;
    private playerAtTable: number | null = null;

    /**
     * @param say checked already (see PlayerApi.say)
     * @param drawings of the commentator
     * @param turns of the commentators when they are two
     */
    add(say: ApiSay, player: number | null, now: number, drawings: ApiDrawing[] = [], turns: ApiTurnToSpeak[] = []): ApiMessage {
        const message: ApiMessage = {
            id: ++this.next,
            kind: say.kind,
            text: say.text,
            player,
            at: now,
            expiresAt: say.ttl === undefined ? null : now + say.ttl,
            ...(say.plan ? { plan: say.plan } : {}),
            ...(say.cuePath ? { cuePath: say.cuePath } : {}),
            ...(say.by ? { by: say.by } : {}),
            ...(drawings.length ? { drawings } : {}),
            ...(turns.length ? { turns } : {}),
        };
        this.state.log.push(message);
        if (this.state.log.length > MESSAGE_LOG) {
            this.state.log.shift();
        }
        if (message.kind === 'commentary' || player === null) {
            this.state.commentary = message;
        } else if (message.kind === 'plan') {
            this.state.plans[player] = message;
        } else if (message.kind === 'comment') {
            this.state.comments[player] = message;
        }
        return message;
    }

    /**
     * The player at the table now: when the other player comes, the plan of the one who left is gone.
     */
    playerAt(player: number): void {
        if (this.playerAtTable !== null && this.playerAtTable !== player) {
            this.state.plans[this.playerAtTable] = null;
        }
        this.playerAtTable = player;
    }

    /** A new frame: the plans are gone */
    clearPlans(): void {
        this.state.plans = [null, null];
    }

    /**
     * Removes the plans and the comments whose time is over.
     */
    expire(now: number): void {
        for (const list of [this.state.plans, this.state.comments]) {
            list.forEach((message, player) => {
                if (message && message.expiresAt !== null && message.expiresAt <= now) {
                    list[player] = null;
                }
            });
        }
        const commentary = this.state.commentary;
        if (commentary && commentary.expiresAt !== null && commentary.expiresAt <= now) {
            this.state.commentary = null;
        }
    }
}
