import { reactive, watch } from 'vue';
import type { GameRecord } from '../match/gameRecord';
import { recordInfo } from '../match/gameRecord';
import { castNow } from '../commentary/commentatorSettings';
import { describeMatch } from '../match/matchFacts';
import type { ScriptShot } from './matchScript';
import type { ReplayState } from '../match/gameState';
import type { CommentaryOfReplay, ReplayCue, ReplayOptions } from './recordReplay';
import type { ApiResult } from '../api/types';
import { appSettings } from '../desktop/appSettings';
import type { ClaudeHost } from '../desktop/host';
import type { NewCommentary } from './replayFiles';
import { replayInstructions } from './replayInstructions';

/** So many shots go to the commentator at once: who does not know the result knows no more than those */
const SHOTS_AT_ONCE: Record<NewCommentary, number> = { asLive: 10, knowing: 10, guessing: 5 };

/** A commentary being written: what the page shows (ReplayBar); null: none */
export const writing = reactive({ now: null as { shots: number; of: number; since: number } | null });

const LINE = /^\W*(\d+)\s+(before|strike|contact|pot|rest)\b\s*([^:\s]*)\s*:\s*(.+)$/;

/** A line that goes on with the words of the one before: the other commentator answers (SNKR-173) */
const ANSWERED = /\n\s*(?=[12]:\s)/g;

/** The words of the commentator as cues of the replay, those about other shots than given left out */
export function readCues(answer: string, shots: readonly ScriptShot[]): ReplayCue[] {
    return answer.replace(ANSWERED, ' ').split('\n').flatMap((line): ReplayCue[] => {
        const [, number, at, name, words] = LINE.exec(line.trim()) ?? [];
        const shot = shots.find(({ n }) => n === Number(number));
        const text = words?.trim();
        if (!shot || !text) {
            return [];
        }
        if (at !== 'pot') {
            return [{ n: shot.n, at: at as ReplayCue['at'], text }];
        }
        // by its time: the balls of snooker have no numbers
        const pot = shot.pots.find(each => each.name === name) ?? shot.pots[0];
        return pot ? [{ n: shot.n, at: 'time', t: pot.t, text }] : [];
    });
}

/** The course of the match, for those who may know it */
function courseOf(record: GameRecord, shots: readonly ScriptShot[]): string {
    const { names, frames } = recordInfo(record);
    return ['THE WHOLE MATCH, shot by shot:', ...shots.map(({ n, short }) => `#${n} ${short}`), `RESULT: ${names[0]} ${frames[0]} – ${frames[1]} ${names[1]}`].join('\n');
}

export interface WritingSetup {
    record: GameRecord;
    shots: readonly ScriptShot[];
    kind: NewCommentary;
    host: ClaudeHost;
    model: string;
    /** Told after every part how many shots have their words */
    onProgress?(shots: number): void;
    /** Aborted: the session ends, the promise rejects */
    signal?: AbortSignal;
}

/** The commentary of the whole match, written before the replay by a session of its own */
export async function writeCommentary({ record, shots, kind, host, model, onProgress, signal }: WritingSetup): Promise<CommentaryOfReplay> {
    const cast = castNow();
    let answered: { resolve(text: string): void; reject(error: Error): void } | null = null;
    const fail = (error: string): void => answered?.reject(new Error(error));
    const session = await host.start({
        model,
        instructions: replayInstructions(kind, cast, describeMatch(record.entries[0].before)),
        tools: [],
        onTool: () => Promise.resolve({ text: 'there are no tools', failed: true }),
        onAnswer: ({ text, error }) => error ? fail(error) : answered?.resolve(text),
        onExit: fail,
    });
    const aborted = (): void => fail('stopped');
    signal?.addEventListener('abort', aborted);
    const ask = (message: string): Promise<string> => new Promise((resolve, reject) => {
        answered = { resolve, reject };
        if (signal?.aborted) {
            aborted();
        } else {
            session.send(message);
        }
    });
    try {
        const cues: ReplayCue[] = [];
        const step = SHOTS_AT_ONCE[kind];
        for (let from = 0; from < shots.length; from += step) {
            const part = shots.slice(from, from + step);
            const last = from + step >= shots.length;
            const message = [
                ...(from === 0 && kind !== 'guessing' ? [courseOf(record, shots), ''] : []),
                ...part.flatMap(({ n, before, after }) => [`#${n} before | ${before}`, `#${n} shot | ${after}`]),
                last ? '(the last shots: say goodbye in the rest of the last one)' : '(more shots follow)',
            ].join('\n');
            cues.push(...readCues(await ask(message), part));
            onProgress?.(Math.min(from + step, shots.length));
        }
        if (!cues.length) {
            throw new Error('the commentator wrote nothing that can be read');
        }
        return { cues, by: cast.who.map(({ commentator }) => commentator.id) };
    } finally {
        signal?.removeEventListener('abort', aborted);
        session.stop();
    }
}

/** What the preparation needs of the API of the game (PlayerApi) */
export interface ReplayApi {
    openReplay(source: { record: GameRecord }, options: ReplayOptions): Promise<ApiResult<{ replay: ReplayState }>>;
    replayState(): ReplayState | null;
    matchScript(record: GameRecord): ApiResult<{ shots: ScriptShot[] }>;
    replayControl(action: 'stop'): unknown;
}

/**
 * Opens the match, has its commentary written while the table waits at the first shot, and gives the words back; null
 * when the player ended the replay meanwhile.
 */
export async function prepareCommentary(api: ReplayApi, host: ClaudeHost, record: GameRecord, kind: NewCommentary): Promise<CommentaryOfReplay | null> {
    const opened = await api.openReplay({ record }, { commentary: 'none', paused: true });
    if (!opened.ok) {
        throw new Error(opened.error);
    }
    const abort = new AbortController();
    const unwatch = watch(() => api.replayState(), replay => replay ?? abort.abort(), { flush: 'sync' });
    try {
        const script = api.matchScript(record);
        if (!script.ok) {
            throw new Error(script.error);
        }
        const { shots } = script;
        writing.now = { shots: 0, of: shots.length, since: Date.now() };
        return await writeCommentary({
            record, shots, kind, host, model: appSettings.commentatorModel, signal: abort.signal,
            onProgress: done => writing.now = writing.now && { ...writing.now, shots: done },
        });
    } catch (error) {
        if (abort.signal.aborted) {
            return null;
        }
        api.replayControl('stop');
        throw error;
    } finally {
        unwatch();
        writing.now = null;
    }
}
