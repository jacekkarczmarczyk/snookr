import type { ApiCall, ApiEventWithSeq, ApiState } from '../src/claude/types';

/** What the page says of the table (SnookrPlayerApi.describe) */
export interface DescribedTable {
    balls: string;
    options: string[];
    places: Record<string, string>;
}

type EventOf<T extends ApiEventWithSeq['type']> = Extract<ApiEventWithSeq, { type: T }>;

export function situation(state: ApiState, table: DescribedTable): string[];
export function shotWords(event: EventOf<'shotCompleted'>, state: ApiState, called: ApiCall | null, moved: string): string[];
export function tableLine(word: string, state: ApiState, table: DescribedTable): string;
export function shotLine(event: EventOf<'shotCompleted'>, state: ApiState, table: DescribedTable, called: ApiCall | null, places: Record<string, string>): string;
export function overLine(event: EventOf<'frameOver'> | EventOf<'matchOver'>, players: ApiState['players'] | undefined): string;
