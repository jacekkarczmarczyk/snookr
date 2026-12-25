import { invoke } from '@tauri-apps/api/core';
import { reactive } from 'vue';
import { recordInfo } from '../../classes/gameRecord';
import type { GameRecord, GameRecorder, RecordInfo } from '../../classes/gameRecord';
import { appSettings } from './appSettings';

/** A replay in the folder of the replays */
export interface ReplayFile {
    file: string;
    info: RecordInfo;
}

/** What went wrong with the last save by itself; null: nothing */
export const replaySaving = reactive({ error: null as string | null });

/** The changes of a match come many at once: the file is written so often (ms) */
const SAVE_TIME = 2000;

const folder = (): string | null => appSettings.replayFolder;

/** Unique by the id, for a human by the rest; Windows does not take every character */
export function replayFileName({ id, rules, game, names }: Pick<GameRecord, 'id' | 'rules' | 'game' | 'names'>): string {
    const words = `${rules || game} ${names.join(' - ')}`.replace(/[^\p{L}\p{N} ._-]+/gu, '_').slice(0, 80).trim();
    return `${id} ${words}.json`;
}

/** The replays, the newest first */
export async function listReplays(): Promise<ReplayFile[]> {
    const files = await invoke<ReplayFile[]>('replays_list', { folder: folder() });
    return files.filter(({ info }) => typeof info?.started === 'string' && Array.isArray(info.names)).sort((a, b) => b.info.started.localeCompare(a.info.started));
}

/** What is in the file, as openReplay takes it */
export const readReplay = async (file: string): Promise<unknown> => JSON.parse(await invoke<string>('replay_read', { folder: folder(), file }));

/** Saves the match, in the place of what was saved of it before */
export async function saveReplay(record: GameRecord): Promise<void> {
    await invoke('replay_write', { folder: folder(), file: replayFileName(record), text: JSON.stringify({ info: recordInfo(record), record }) });
}

export const replaysFolder = (): Promise<string> => invoke('replays_folder', { folder: folder() });
export const showReplays = (): Promise<void> => invoke('replays_show', { folder: folder() });
/** The player chooses the folder; null when they give up */
export const chooseReplayFolder = (): Promise<string | null> => invoke('folder_choose', { folder: folder() });

/** Every match goes to a file while it is played, when the player wants it (the settings) */
export function saveMatches(recorder: Pick<GameRecorder, 'onSaved'>): void {
    let waiting: GameRecord | null = null;
    recorder.onSaved(record => {
        if (!appSettings.saveReplays) {
            return;
        }
        const save = async (): Promise<void> => {
            const now = waiting;
            waiting = null;
            if (now) {
                replaySaving.error = await saveReplay(now).then(() => null, String);
            }
        };
        if (waiting && waiting !== record) {
            // the next match has begun: the one before does not wait
            void save();
        }
        if (!waiting) {
            setTimeout(() => void save(), SAVE_TIME);
        }
        waiting = record;
    });
}
