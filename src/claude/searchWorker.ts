import { searchPart, tableOf } from '../shots/shotSearch';
import type { SearchPart, ShotGoal, TableCopy } from '../shots/shotSearch';

/** A part of the search off the thread of the page (searchShots.ts): the cue and the lines go on meanwhile */
self.onmessage = ({ data }: MessageEvent<{ table: TableCopy; goal: ShotGoal; part: SearchPart }>) => {
    self.postMessage(searchPart(tableOf(data.table), data.goal, data.part));
};
