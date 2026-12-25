import type { ApiEvent, ApiState } from '../src/api/types';

/** What the page takes of the module; the rest is for the scripts */
export function isTurnOf(state: ApiState, player: number): boolean;
export function isSettled(events: readonly ApiEvent[]): boolean;
export function silenceWatch(now: number, random?: () => number, isSaving?: () => boolean): {
    said(text: string, at: number): void;
    told(at: number, quiet?: boolean): void;
    isDue(at: number): boolean;
};
