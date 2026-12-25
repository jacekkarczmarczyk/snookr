import { invoke } from '@tauri-apps/api/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { GameRecord } from '../match/gameRecord';
import { RECORD_FORMAT, recordInfo } from '../match/gameRecord';
import { PHYSICS_VERSION } from '../physics/flatPhysics';
import { recordedTable } from '../table/testing';
import { setLocale } from '../texts/i18n';
import { readReplayFile } from './recordReplay';
import { appSettings, validSettings } from '../desktop/appSettings';
import { listReplays, replayFileName, replaySaving, saveMatches } from './replayFiles';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

function match(id: string, frames: [number, number] = [1, 0], winner: number | null = 1): GameRecord {
    const before = { frames } as GameRecord['entries'][0]['before'];
    const shot = { player: 0 } as GameRecord['entries'][0]['shot'];
    return {
        format: RECORD_FORMAT, physics: PHYSICS_VERSION, tableShape: recordedTable(), id, started: `2026-12-25T10:00:0${id}Z`, game: 'pool', rules: '9ball', names: ['Ann', 'Claude'],
        entries: [{ n: 1, before, shot, result: { potted: [], firstTouched: null, points: [0, 0], message: null, winner } }, { n: 2, before }],
    };
}

let files: Record<string, string>;
let full: boolean;

beforeEach(() => {
    vi.useFakeTimers();
    files = {};
    full = false;
    Object.assign(appSettings, validSettings({ saveReplays: true, replayFolder: 'D:\\replays' }));
    vi.mocked(invoke).mockImplementation((command, args) => {
        const { folder, file, text } = args as Record<string, string>;
        expect(folder).toBe('D:\\replays');
        if (command === 'replays_list') {
            return Promise.resolve(Object.entries(files).map(([name, content]) => ({ file: name, info: (JSON.parse(content) as { info: unknown }).info })));
        }
        if (full) {
            return Promise.reject(new Error('the disk is full'));
        }
        files[file] = text;
        return Promise.resolve();
    });
});

afterEach(() => vi.useRealTimers());

/** A recorder that tells what the test wants */
function recorder() {
    let tell: (record: GameRecord) => void = () => undefined;
    saveMatches({ onSaved: listener => tell = listener });
    return (record: GameRecord) => tell(record);
}

it('names the file after the match, without what Windows does not take (SNKR-184)', () => {
    expect(replayFileName({ id: '20261225-100000', rules: 'wpa', game: '9ball', names: ['Żółw: 1/2', 'Claude?'] })).toBe('20261225-100000 9-ball wpa Żółw_ 1_2 - Claude_.json');
});

it('has the game in English in the name of the file, in every language of the page', () => {
    setLocale('pl');
    expect(replayFileName({ id: '1', rules: '', game: 'straight', names: ['Ann', 'Bob'] })).toBe('1 Straight pool Ann - Bob.json');
    expect(replayFileName({ id: '1', rules: '', game: 'regular', names: ['Ann', 'Bob'] })).toBe('1 Snooker Ann - Bob.json');
});

it('counts the frame the last shot won', () => {
    expect(recordInfo(match('1'))).toMatchObject({ shots: 1, frames: [1, 1] });
    expect(recordInfo(match('1', [2, 0], null)).frames).toEqual([2, 0]);
});

it('writes a match once for many changes of it, as a file that can be played again', async () => {
    const tell = recorder();
    const record = match('1');
    tell(record);
    record.names = ['Ann', 'Bob'];
    tell(record);
    expect(files).toEqual({});
    await vi.runAllTimersAsync();
    expect(vi.mocked(invoke).mock.calls.filter(([command]) => command === 'replay_write')).toHaveLength(1);
    const [content] = Object.values(files);
    expect(readReplayFile(JSON.parse(content))).toMatchObject({ id: '1', names: ['Ann', 'Bob'] });
    vi.mocked(invoke).mockClear();
});

it('keeps both matches when the next one begins at once, the newest first on the list', async () => {
    const tell = recorder();
    tell(match('1'));
    tell(match('2'));
    await vi.runAllTimersAsync();
    expect((await listReplays()).map(({ info }) => info.id)).toEqual(['2', '1']);
});

it('writes nothing when the player does not want it, and says when it cannot', async () => {
    const tell = recorder();
    appSettings.saveReplays = false;
    tell(match('1'));
    await vi.runAllTimersAsync();
    expect(files).toEqual({});
    appSettings.saveReplays = true;
    full = true;
    tell(match('1'));
    await vi.runAllTimersAsync();
    expect(replaySaving.error).toContain('the disk is full');
    full = false;
    tell(match('1'));
    await vi.runAllTimersAsync();
    expect(replaySaving.error).toBeNull();
});
