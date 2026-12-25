import type { ApiEvent, ApiState } from '../src/claude/types';

/** What the page takes of the module; the rest is for the scripts */
export function isTurnOf(state: ApiState, player: number): boolean;
export function isSettled(events: readonly ApiEvent[]): boolean;
export function silenceWatch(now: number, random?: () => number): {
    said(text: string, at: number): void;
    told(at: number): void;
    isDue(at: number): boolean;
};
