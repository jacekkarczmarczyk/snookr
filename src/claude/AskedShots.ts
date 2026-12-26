import { watch } from 'vue';
import type { CourseEvent } from '../shots/shotCourse';
import { texts } from '../texts/i18n';
import type { AskedOfClaude, TrainingApi, TrainingApiHost } from './TrainingApi';

/** Claude run by the game for the training (app/TrainingClaude.ts) */
export interface AskedClaude {
    /** Plays the shot asked for or does not; its words for the user */
    play(asked: AskedOfClaude, signal: AbortSignal): Promise<{ text: string; played: boolean }>;
    /** Nobody trains any more */
    stop(): void;
}

/**
 * Who plays the shot the user has asked for (SNKR-237). A ball or a pocket pointed at and nothing written: the game itself
 * finds the shot. Else Claude: the one that waits outside of the page (claude-training.mjs wait), or the one the game
 * runs; without any the shot waits.
 */
export class AskedShots {
    private run: AbortController | null = null;

    /** @param claude null: the game cannot run it here */
    constructor(private readonly host: TrainingApiHost, private readonly api: TrainingApi, private readonly claude: AskedClaude | null) {
        watch(() => host.getGameState().training?.asked?.stage, stage => {
            if (stage === 'sent') {
                void this.play();
            } else if (stage !== 'taken') {
                // given up by the user; or played: then it does not matter
                this.run?.abort();
            }
        }, { flush: 'sync' });
        watch(() => !host.getGameState().training, left => left && claude?.stop(), { flush: 'sync' });
    }

    private async play(): Promise<void> {
        const { training } = this.host;
        const asked = this.api.askedNow();
        if (!asked) {
            return;
        }
        const byGame = !asked.note && (asked.ball !== null || asked.pocket !== null);
        if (!byGame && (this.host.getGameState().training!.claudeListens || !this.claude)) {
            return;
        }
        const run = this.run = new AbortController();
        training.takeAsked(byGame);
        try {
            const { text, played } = await (byGame ? this.playFound(asked, run.signal) : this.claude!.play(asked, run.signal));
            if (played || !run.signal.aborted) {
                this.tell(text, !played);
            }
        } catch (error) {
            console.warn('Snookr: the shot asked for:', error);
            if (!run.signal.aborted) {
                this.tell(error instanceof Error ? error.message : String(error), true);
            }
        }
    }

    private tell(text: string, refused: boolean): void {
        if (refused) {
            // the table is the user's again
            this.host.training.ask(false);
        }
        this.host.training.tell(text, refused);
    }

    /** The best shot found that does what was pointed at */
    private async playFound({ ball, pocket, through }: AskedOfClaude, signal: AbortSignal): Promise<{ text: string; played: boolean }> {
        const words = texts().ui.training;
        const to = pocket && pocket.along[0] + pocket.across[0];
        const answer = await this.api.search({ ball: ball ?? undefined, pocket: to ?? undefined, through }, signal);
        if (!answer.ok) {
            return { text: answer.error, played: false };
        }
        const [best] = answer.shots;
        if (!best || signal.aborted) {
            return { text: words.notFound({ ball: ball && ballWords(ball), pocket: to }), played: false };
        }
        const played = await this.api.shoot(best);
        return played.ok ? { text: playedWords(played.events, ball), played: true } : { text: played.error, played: false };
    }
}

/** The number, or the colour in the language of the game */
function ballWords(name: string): string {
    const { balls } = texts().rules;
    return /^r\d+$/.test(name) ? balls.red : (balls as Record<string, string>)[name] ?? name;
}

/** E.g. the 9 off the bottom cushion, over the 7, to the bottom left pocket */
function playedWords(events: readonly CourseEvent[], asked: string | null): string {
    const at = events.findIndex(event => event.type === 'pot' && (asked === null ? event.ball !== 'white' : event.ball === asked));
    const pot = events[at];
    if (pot?.type !== 'pot') {
        return '';
    }
    const sides = (before: readonly CourseEvent[], ball: string) => before.flatMap(event => event.type === 'cushion' && event.ball === ball ? [event.side] : []).filter((side, i, all) => side !== all[i - 1]);
    const first = events.findIndex(({ type }) => type === 'hit');
    // the balls it touches when it rolls already
    const touched = events.slice(0, at).flatMap(event => event.type === 'hit' && event.balls.includes(pot.ball) ? [event.balls.find(each => each !== pot.ball)!] : []).slice(1);
    return texts().ui.training.playedShot({
        ball: ballWords(pot.ball), kick: sides(events.slice(0, first), 'white'), bank: sides(events.slice(0, at), pot.ball), over: [...new Set(touched)].map(ballWords), pocket: pot.pocket,
    });
}
