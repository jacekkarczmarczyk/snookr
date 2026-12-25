import type { ApiCall, ApiEventWithSeq, ApiState } from '../src/api/types';

/** What the page says of the table (PlayerApi.describe) */
export interface DescribedTable {
    balls: string;
    options: string[];
    places: Record<string, string>;
    /** How the balls went in the last shot: clean or off a cushion, how near a miss was */
    course?: string[];
    /** The rules of the game (the name of the file in the skill of the commentator) and how the match is set up */
    match?: { rules: string; setup: string };
}

type EventOf<T extends ApiEventWithSeq['type']> = Extract<ApiEventWithSeq, { type: T }>;

export function situation(state: ApiState, table: DescribedTable): string[];
export function shotWords(event: EventOf<'shotCompleted'>, state: ApiState, called: ApiCall | null, moved: string, course?: readonly string[]): string[];
export function tableLine(word: string, state: ApiState, table: DescribedTable): string;
export function shotLine(event: EventOf<'shotCompleted'>, state: ApiState, table: DescribedTable, called: ApiCall | null, places: Record<string, string>): string;
export function overLine(event: EventOf<'frameOver'> | EventOf<'matchOver'>, players: ApiState['players'] | undefined): string;
