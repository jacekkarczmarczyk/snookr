import { invoke } from '@tauri-apps/api/core';
import { reactive } from 'vue';
import { recordInfo } from '../match/gameRecord';
import type { GameRecord, GameRecorder, RecordInfo } from '../match/gameRecord';
import { texts } from '../texts/i18n';
import type { CommentaryOfReplay } from './recordReplay';
import { appSettings } from '../desktop/appSettings';

/**
 * A commentary written for the replay (SNKR-185): as if live, by one who knows the match; as a replay by one who knows
 * the result; as a replay by one who does not
 */
export const NEW_COMMENTARIES = ['asLive', 'knowing', 'guessing'] as const;
export type NewCommentary = typeof NEW_COMMENTARIES[number];
export type WrittenCommentaries = Partial<Record<NewCommentary, CommentaryOfReplay>>;

/** What is in a file */
export interface StoredReplay {
    record: GameRecord;
    commentaries?: WrittenCommentaries;
}

/** A replay in the folder of the replays */
export interface ReplayFile {
    file: string;
    info: RecordInfo & { commentaries?: NewCommentary[] };
}

/** What went wrong with the last save by itself; null: nothing */
export const replaySaving = reactive({ error: null as string | null });

/** The changes of a match come many at once: the file is written so often (ms) */
const SAVE_TIME = 2000;

const folder = (): string | null => appSettings.replayFolder;

/** Unique by the id, for a human by the rest, the game always in English; Windows does not take every character */
export function replayFileName({ id, rules, game, names }: Pick<GameRecord, 'id' | 'rules' | 'game' | 'names'>): string {
    const words = [texts('en').ui.games[game]?.name ?? game, rules, names.join(' - ')].filter(Boolean).join(' ').replace(/[^\p{L}\p{N} ._-]+/gu, '_').slice(0, 80).trim();
    return `${id} ${words}.json`;
}

/** The replays, the newest first */
export async function listReplays(): Promise<ReplayFile[]> {
    const files = await invoke<ReplayFile[]>('replays_list', { folder: folder() });
    return files.filter(({ info }) => typeof info?.started === 'string' && Array.isArray(info.names)).sort((a, b) => b.info.started.localeCompare(a.info.started));
}

export const readReplay = async (file: string): Promise<StoredReplay> => JSON.parse(await invoke<string>('replay_read', { folder: folder(), file })) as StoredReplay;

/** Saves the match, in the place of what was saved of it before */
export async function saveReplay({ record, commentaries = {} }: StoredReplay, file = replayFileName(record)): Promise<void> {
    const info = { ...recordInfo(record), commentaries: Object.keys(commentaries) };
    await invoke('replay_write', { folder: folder(), file, text: JSON.stringify({ info, record, commentaries }) });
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
                replaySaving.error = await saveReplay({ record: now }).then(() => null, String);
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
