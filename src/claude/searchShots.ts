import { searchPart, searchParts, tableOf } from '../shots/shotSearch';
import type { FoundShot, SearchPart, ShotGoal, TableCopy, TriedShot } from '../shots/shotSearch';

/** The most workers at once; the page itself needs a core too */
const MAX_WORKERS = 4;
/** So many parts are searched even when a good shot is found at once: the other ones may be better */
const LEAST_PARTS = 4;
/** A shot good enough to look no further (FoundShot.score) */
const GOOD = 0.8;

export interface SearchOptions {
    signal?: AbortSignal;
    /** Some of the shots tried, to be shown while it goes on */
    onTries?(tries: TriedShot[]): void;
}

/** All the shots found, in no order; stopped by the signal: those till then */
export type SearchShots = (table: TableCopy, goal: ShotGoal, options?: SearchOptions) => Promise<FoundShot[]>;

type PartResult = ReturnType<typeof searchPart>;
type RunPart = (goal: ShotGoal, part: SearchPart, lane: number) => Promise<PartResult>;

/** Straight to a ball first: a kick nobody has asked for only when there is no other shot */
async function searchAll(goal: ShotGoal, options: SearchOptions, lanes: number, run: RunPart): Promise<FoundShot[]> {
    const straight = await searchParted({ ...goal, kick: goal.kick ?? 0 }, options, lanes, run);
    return goal.kick !== undefined || straight.length || options.signal?.aborted ? straight : searchParted(goal, options, lanes, run);
}

/**
 * @param run searches one part
 * @param lanes how many of them at once
 */
async function searchParted(goal: ShotGoal, { signal, onTries }: SearchOptions, lanes: number, run: RunPart): Promise<FoundShot[]> {
    const parts = searchParts(goal);
    const found: FoundShot[] = [];
    let [next, done] = [0, 0];
    const isOver = (): boolean => !!signal?.aborted || next >= parts.length || (done >= LEAST_PARTS && found.some(({ score }) => score >= GOOD));
    await Promise.all(Array.from({ length: Math.min(lanes, parts.length) }, async (_, lane) => {
        while (!isOver()) {
            const result = await run(goal, parts[next++], lane);
            done++;
            found.push(...result.found);
            if (!signal?.aborted && result.tries.length) {
                onTries?.(result.tries);
            }
        }
    }));
    return found;
}

/** In workers, started with the first search and kept for the next ones; those of a search given up are ended */
export function searchInWorkers(): SearchShots {
    let idle: Worker[] = [];
    return async (table, goal, options = {}) => {
        const own: Worker[] = [];
        const { signal } = options;
        const none: PartResult = { found: [], tries: [] };
        const run: RunPart = (wanted, part, lane) => new Promise((resolve, reject) => {
            const worker = own[lane] ??= idle.pop() ?? new Worker(new URL('./searchWorker.ts', import.meta.url), { type: 'module' });
            const stop = (): void => resolve(none);
            signal?.addEventListener('abort', stop, { once: true });
            worker.onmessage = ({ data }: MessageEvent<PartResult>) => {
                signal?.removeEventListener('abort', stop);
                resolve(data);
            };
            worker.onerror = event => reject(new Error(event.message || 'the search failed'));
            worker.postMessage({ table, goal: wanted, part });
        });
        try {
            const found = await searchAll(goal, options, Math.min(MAX_WORKERS, Math.max(1, navigator.hardwareConcurrency - 1)), run);
            if (!signal?.aborted) {
                idle = [...idle, ...own.splice(0)];
            }
            return found;
        } finally {
            // given up or failed: they may still be at their parts
            own.forEach(worker => worker.terminate());
        }
    };
}

/** On the thread that asks, for the tests */
export const searchHere: SearchShots = (table, goal, options = {}) => {
    const game = tableOf(table);
    return searchAll(goal, options, 1, async (wanted, part) => searchPart(game, wanted, part));
};
