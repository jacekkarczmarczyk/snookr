import { watch } from 'vue';
import { runCommand } from '../../bridge/connection';
import type { ConnectedPage, PageConnection } from '../../bridge/connection';
import type { ApiEventWithSeq, ApiResult, ApiState } from '../../api/types';
import type { FindOffers } from './findOffers';
import { GameCommentator } from '../../commentary/GameCommentator';
import { GamePlayer } from './GamePlayer';
import type { GameCall } from '../../api/types';
import type { ClaudeHost } from '../../desktop/host';

export interface MatchSettings {
    player1Model: string;
    player2Model: string;
    commentatorModel: string;
    /** The commentator is quiet when nothing happens; it counts at once, also during the match */
    saveTokens: boolean;
    /** What the commentator is told; other during the match when another one is chosen */
    commentatorInstructions: string;
}

/**
 * Claude in the match, run by the game itself (SNKR-182): a session for each player of Claude and one for the
 * commentator, started with the match and stopped with it. For the page it is a connection like the dev server, only
 * that nobody has to be asked to come.
 */
export class ClaudeMatch implements PageConnection {
    readonly runsClaude = true;
    private page: ConnectedPage | null = null;
    private readonly players = new Map<number, GamePlayer>();
    private commentator: GameCommentator | null = null;
    /** The commentator has been started in this match (it is not started again after a trouble) */
    private commentated = false;
    private readonly troubled = new Set<string>();
    /** The events one after another: the sessions are started before the next one is told */
    private queue: Promise<void> = Promise.resolve();

    /**
     * @param settings as they are now; the models count from the start of a match
     * @param isCommentatorOn reactive: whether the match is commentated, turned on and off in the game
     */
    constructor(private readonly host: ClaudeHost, private readonly findOffers: FindOffers, private readonly settings: () => MatchSettings, private readonly isCommentatorOn: () => boolean) {}

    connect(page: ConnectedPage): void {
        this.page = page;
        this.tellClients();
        page.subscribe?.(event => {
            this.queue = this.queue.then(() => this.tell(event as unknown as ApiEventWithSeq)).catch((error: unknown) => console.warn('Snookr:', error));
        });
        watch(this.isCommentatorOn, on => {
            this.commentator?.turn(on);
            this.tellClients();
        }, { flush: 'sync' });
        window.addEventListener('pagehide', () => this.stop());
    }

    /** Those in trouble try once more */
    retry(): void {
        const troubled = [...this.troubled];
        this.troubled.clear();
        troubled.forEach(client => {
            if (client === 'commentator') {
                this.page?.onTrouble?.(client, null);
                this.startCommentator();
            } else {
                this.players.get(Number(client))?.retry();
            }
        });
        this.tellClients();
    }

    private async tell(event: ApiEventWithSeq): Promise<void> {
        if (event.type === 'matchStarted' || event.type === 'matchLeft') {
            this.stop();
            return;
        }
        if (event.type === 'turn' || event.type === 'question') {
            await this.start();
        }
        this.players.forEach(player => player.tell(event));
        this.commentator?.tell(event);
        if (event.type === 'matchOver') {
            // the commentator says goodbye and goes by itself
            this.players.forEach(player => player.stop());
            this.players.clear();
        }
    }

    /** The sessions of the match that are not there yet */
    private async start(): Promise<void> {
        const answer = await this.game<{ state: ApiState }>('getState');
        const replay = await this.game<{ replay: unknown }>('replayControl', { action: 'status' });
        if (replay.ok && replay.replay) {
            // a record has just been opened: nobody plays, and it has a commentary of its own
            if (this.commentator || this.players.size) {
                this.stop();
            }
            return;
        }
        if (!answer.ok || answer.state.winner !== null) {
            return;
        }
        const { player1Model, player2Model } = this.settings();
        answer.state.players.forEach(({ level }, player) => {
            if (level !== null && !this.players.has(player)) {
                this.players.set(player, new GamePlayer({
                    player,
                    game: this.game,
                    host: this.host,
                    findOffers: this.findOffers,
                    model: player === 0 ? player1Model : player2Model,
                    onTrouble: trouble => this.trouble(String(player), trouble),
                }));
            }
        });
        if (!this.commentated) {
            this.commentated = true;
            this.startCommentator();
        }
    }

    private startCommentator(): void {
        const { commentatorModel } = this.settings();
        this.commentator = new GameCommentator({
            game: this.game,
            host: this.host,
            model: commentatorModel,
            instructions: () => this.settings().commentatorInstructions,
            on: this.isCommentatorOn(),
            isSaving: () => this.settings().saveTokens,
            onTrouble: trouble => {
                this.commentator = null;
                this.trouble('commentator', trouble);
            },
        });
        this.tellClients();
    }

    private stop(): void {
        this.players.forEach(player => player.stop());
        this.players.clear();
        this.commentator?.stop();
        this.commentator = null;
        this.commentated = false;
        this.troubled.forEach(client => this.page?.onTrouble?.(client, null));
        this.troubled.clear();
        this.tellClients();
    }

    private trouble(client: string, trouble: string | null): void {
        if (trouble === null) {
            this.troubled.delete(client);
        } else {
            console.warn(`Snookr: Claude (${client}): ${trouble}`);
            this.troubled.add(client);
        }
        this.page?.onTrouble?.(client, trouble);
        this.tellClients();
    }

    /** A player of Claude comes when it is needed: it is away only in trouble */
    private tellClients(): void {
        this.page?.onClients?.([...['0', '1'].filter(client => !this.troubled.has(client)), ...(this.commentator && this.isCommentatorOn() ? ['commentator'] : [])]);
    }

    private readonly game: GameCall = async <T extends object>(cmd: string, args?: unknown, player?: number) => {
        if (!this.page) {
            return { ok: false, error: 'no game' };
        }
        return await runCommand(this.page.handlers, { cmd, args, player }) as ApiResult<T>;
    };
}
