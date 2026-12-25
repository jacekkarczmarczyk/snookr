import { isTauri } from '@tauri-apps/api/core';
import { defineComponent, inject, nextTick, ref } from 'vue';
import type { RecordInfo } from '../classes/gameRecord';
import { listReplays, readReplay, replaySaving, saveReplay } from '../claude/app/replayFiles';
import { CLAUDE_API } from '../claude/claudeView';
import type { ReplayCommentary } from '../claude/recordReplay';
import { getLocale, texts } from '../texts/i18n';
import { SnookrUiBar } from './SnookrUiBar';
import { SnookrUiRoundButton } from './SnookrUiRoundButton';

/** A match to play again: in a file, or only among the last ones the game remembers */
interface Match {
    info: RecordInfo;
    file: string | null;
}

/**
 * The button of the replays with their dialog (SNKR-184): the matches in the files of the app and the last ones the game
 * remembers, which can be saved there too; the one chosen is played again with the commentary of the match or without.
 */
export const SnookrUiReplays = defineComponent({
    name: 'SnookrUiReplays',
    setup() {
        const api = inject(CLAUDE_API, null);
        const files = isTauri();
        const open = ref(false);
        const dialog = ref<HTMLDialogElement | null>(null);
        const matches = ref<Match[] | null>(null);
        const chosen = ref<string | null>(null);
        const commentary = ref<ReplayCommentary>('live');
        const error = ref<string | null>(null);

        const read = async (): Promise<void> => {
            const remembered = api?.records();
            const saved = files ? await listReplays().catch((reason: unknown) => {
                error.value = String(reason);
                return [];
            }) : [];
            const known = new Set(saved.map(({ info }) => info.id));
            const rest = remembered?.ok ? remembered.records.filter(({ id }) => !known.has(id)).map(info => ({ info, file: null })) : [];
            matches.value = [...saved, ...rest].sort((a, b) => b.info.started.localeCompare(a.info.started));
        };
        const show = async (): Promise<void> => {
            error.value = replaySaving.error;
            chosen.value = null;
            open.value = true;
            void read();
            await nextTick();
            dialog.value?.showModal();
        };
        const close = (): void => {
            dialog.value?.close();
            open.value = false;
        };

        const save = async ({ info }: Match): Promise<void> => {
            const kept = api?.record(info.id);
            error.value = kept?.ok ? await saveReplay(kept.record).then(() => null, String) : kept?.error ?? null;
            await read();
        };
        const play = async ({ info, file }: Match): Promise<void> => {
            try {
                const source = file === null ? { id: info.id } : { record: await readReplay(file) };
                const result = await api!.openReplay(source, { commentary: commentary.value });
                if (!result.ok) {
                    error.value = texts().ui.replay.failed(result.error);
                } else {
                    close();
                }
            } catch (reason) {
                error.value = texts().ui.replay.failed(String(reason));
            }
        };

        const renderMatch = (match: Match) => {
            const { ui } = texts();
            const { info, file } = match;
            const { id, names, frames, game, shots, started } = info;
            const active = chosen.value === id;
            return (
                <li key={id} class={['snookr-ui-replays__match', { 'is-active': active }]}>
                    <button type="button" class="snookr-ui-replays__row" aria-expanded={active} onClick={() => chosen.value = active ? null : id}>
                        <span class="snookr-ui-replays__names">
                            {names[0]} <b>{(frames ?? ['–', '–']).join(' : ')}</b> {names[1]}
                        </span>
                        <small>
                            {[ui.games[game]?.name ?? game, new Date(started).toLocaleString(getLocale(), { dateStyle: 'medium', timeStyle: 'short' }), ui.replays.shots(shots)].join(' · ')}
                        </small>
                    </button>
                    {active && (
                        <div class="snookr-ui-replays__play">
                            <label class="snookr-ui-sound-menu__voice">
                                <span>{ui.replays.commentary}</span>
                                <select value={commentary.value} onChange={(event: Event) => commentary.value = (event.target as HTMLSelectElement).value as ReplayCommentary}>
                                    {(['live', 'none'] as const).map(each => <option key={each} value={each}>{ui.replay.commentaries[each]}</option>)}
                                </select>
                            </label>
                            {files && file === null && <button type="button" class="snookr-ui-choice__option" onClick={() => void save(match)}>{ui.replays.save}</button>}
                            <button type="button" class="snookr-ui-choice__option" onClick={() => void play(match)}>▶ {ui.replays.play}</button>
                        </div>
                    )}
                </li>
            );
        };

        return () => {
            if (!api) {
                return null;
            }
            const { ui } = texts();
            return (
                <>
                    <SnookrUiRoundButton title={ui.replays.title} onClick={() => void show()}>
                        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none">
                            <path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5M4.5 4v4h4" />
                            <path d="M10.5 9.2v5.6l4.4-2.8z" fill="currentColor" stroke="none" />
                        </svg>
                    </SnookrUiRoundButton>
                    {open.value && (
                        <dialog
                            ref={dialog}
                            class="snookr-ui-choice"
                            aria-label={ui.replays.title}
                            onClose={() => open.value = false}
                            // a click on the backdrop (the dialog itself, outside of its panel) closes it
                            onClick={(event: MouseEvent) => event.target === dialog.value && close()}
                        >
                            <SnookrUiBar class="snookr-ui-choice__panel snookr-ui-replays">
                                <div class="snookr-ui-choice__title snookr-ui-gold">{ui.replays.title}</div>
                                {error.value && <p class="snookr-ui-replays__error" role="alert">{error.value}</p>}
                                {matches.value?.length === 0 && <p class="snookr-ui-app-settings__note">{ui.replays.none}</p>}
                                <ul class="snookr-ui-replays__list">{matches.value?.map(renderMatch)}</ul>
                                <div class="snookr-ui-choice__options">
                                    <button type="button" class="snookr-ui-choice__option snookr-ui-sound-menu__close" onClick={close}>{ui.settings.close}</button>
                                </div>
                            </SnookrUiBar>
                        </dialog>
                    )}
                </>
            );
        };
    },
});
