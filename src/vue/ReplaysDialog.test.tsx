// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils';
import { beforeAll, expect, it, vi } from 'vitest';
import { CLAUDE_API } from '../claude/claudeView';
import type { PlayerApi } from '../claude/PlayerApi';
import { RECORD_FORMAT } from '../match/gameRecord';
import type { RecordInfo } from '../match/gameRecord';
import { PHYSICS_VERSION } from '../physics/flatPhysics';
import { texts } from '../texts/i18n';
import { ReplaysDialog } from './ReplaysDialog';

beforeAll(() => {
    // happy-dom has no modal dialogs
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
        this.setAttribute('open', '');
    };
});

it('lists a match of another version, but says why it cannot be played again instead of playing it (SNKR-195)', async () => {
    const info = (id: string, versions: Pick<RecordInfo, 'format' | 'physics'>): RecordInfo => ({
        ...versions, id, started: `2026-12-25T10:00:0${id}Z`, game: '9ball', rules: '', names: ['Ann', 'Bob'], shots: 3, frames: [1, 0],
    });
    const records = [
        info('1', {}),
        info('2', { format: '99.0', physics: PHYSICS_VERSION }),
        info('3', { format: RECORD_FORMAT, physics: PHYSICS_VERSION }),
    ];
    const api = { records: () => ({ ok: true, records }), record: vi.fn(), openReplay: vi.fn() } as unknown as PlayerApi;
    const wrapper = mount(ReplaysDialog, { global: { provide: { [CLAUDE_API as symbol]: api } }, attachTo: document.body });
    await wrapper.get('button').trigger('click');
    await flushPromises();

    const { replay, replays } = texts().ui;
    const rows = wrapper.findAll('.snookr-ui-replays__row');
    // the newest first
    expect(rows.map(row => row.find('.snookr-ui-replays__trouble').exists() ? row.get('.snookr-ui-replays__trouble').text() : null))
        .toEqual([null, replay.failed(replay.troubles.newer), replay.failed(replay.troubles.older)]);
    expect(rows.map(row => (row.element as HTMLButtonElement).disabled)).toEqual([false, true, true]);

    await rows[1].trigger('click');
    expect(wrapper.find('.snookr-ui-replays__play').exists()).toBe(false);
    await rows[0].trigger('click');
    expect(wrapper.get('.snookr-ui-replays__play').text()).toContain(replays.play);
    wrapper.unmount();
});
