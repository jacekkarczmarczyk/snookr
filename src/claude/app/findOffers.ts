import type { Offers } from '../../../scripts/claudeOffers.mjs';
import type { ApiState } from '../../api/types';

export type FindOffers = (state: ApiState, player: number) => Promise<Offers | null>;

/** The search in a worker, started with the first question; null: it failed (the player goes by the table itself) */
export function offersInWorker(): FindOffers {
    let worker: Worker | null = null;
    let last = 0;
    const waiting = new Map<number, (offers: Offers | null) => void>();
    const start = (): Worker => {
        const started = new Worker(new URL('./offersWorker.ts', import.meta.url), { type: 'module' });
        started.onmessage = ({ data }: MessageEvent<{ id: number; offers: Offers }>) => {
            waiting.get(data.id)?.(data.offers);
            waiting.delete(data.id);
        };
        started.onerror = () => {
            waiting.forEach(resolve => resolve(null));
            waiting.clear();
            started.terminate();
            worker = null;
        };
        return started;
    };
    return (state, player) => new Promise(resolve => {
        worker ??= start();
        waiting.set(++last, resolve);
        // the state holds some reactive objects of the page, which cannot be posted
        worker.postMessage({ id: last, state: JSON.parse(JSON.stringify(state)) as ApiState, player });
    });
}
