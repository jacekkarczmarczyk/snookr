import { isTauri } from '@tauri-apps/api/core';
import { defineComponent, inject, nextTick, ref } from 'vue';
import { desktopHost } from '../claude/app/desktopHost';
import { prepareCommentary } from '../claude/app/replayCommentary';
import { listReplays, NEW_COMMENTARIES, readReplay, replaySaving, saveReplay } from '../claude/app/replayFiles';
import type { NewCommentary, ReplayFile, StoredReplay } from '../claude/app/replayFiles';
import { CLAUDE_API } from '../claude/claudeView';
import { getLocale, texts } from '../texts/i18n';
import { SnookrUiBar } from './SnookrUiBar';
import { replayTrouble } from './SnookrUiReplay';
import { SnookrUiRoundButton } from './SnookrUiRoundButton';

/** The commentary of the match, one written for the replay (SNKR-185), or none */
type Commentary = 'live' | NewCommentary | 'none';

const isNew = (commentary: Commentary): commentary is NewCommentary => (NEW_COMMENTARIES as readonly string[]).includes(commentary);

/** Why the last replay could not be played, shown when the list is opened again (the page has gone to the game) */
let lastError: string | null = null;

/** A match to play again: in a file, or only among the last ones the game remembers */
interface Match {
    info: ReplayFile['info'];
    file: string | null;
}

/**
 * The button of the replays with their dialog (SNKR-184): the matches in the files of the app and the last ones the game
 * remembers, which can be saved there too; the one chosen is played again with the commentary of the match, one written
 * for the replay by Claude (SNKR-185, kept in the file) or without.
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
        const commentary = ref<Commentary>('live');
        /** The commentary written before is written once more */
        const anew = ref(false);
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
            error.value = replaySaving.error ?? lastError;
            lastError = null;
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
            error.value = kept?.ok ? await saveReplay({ record: kept.record }).then(() => null, String) : kept?.error ?? null;
            await read();
        };
        const load = async ({ info, file }: Match): Promise<StoredReplay> => {
            if (file !== null) {
                return readReplay(file);
            }
            const kept = api!.record(info.id);
            if (!kept.ok) {
                throw new Error(kept.error);
            }
            return { record: kept.record };
        };
        const play = async (match: Match): Promise<void> => {
            const kind = commentary.value;
            const again = anew.value;
            try {
                const { record, commentaries } = await load(match);
                close();
                let result: { ok: boolean; error?: string };
                if (isNew(kind)) {
                    let cues = again ? undefined : commentaries?.[kind]?.cues;
                    if (!cues) {
                        cues = await prepareCommentary(api!, desktopHost(), record, kind) ?? undefined;
                        if (!cues) {
                            return;
                        }
                        // the replay goes on also when the file cannot be written
                        lastError = await saveReplay({ record, commentaries: { ...commentaries, [kind]: { cues } } }, match.file ?? undefined).then(() => null, String);
                    }
                    result = await api!.openReplay({ record: { ...record, replayCommentary: { cues } } }, { commentary: 'replay' });
                } else {
                    result = await api!.openReplay({ record }, { commentary: kind });
                }
                if (!result.ok) {
                    throw new Error(result.error);
                }
            } catch (reason) {
                const words = texts().ui.replay.failed(reason instanceof Error ? reason.message : String(reason));
                replayTrouble.show(words);
                error.value = words;
            }
        };

        const renderMatch = (match: Match) => {
            const { ui } = texts();
            const { info, file } = match;
            const { id, names, frames, game, shots, started } = info;
            const active = chosen.value === id;
            const written = info.commentaries ?? [];
            const again = isNew(commentary.value) && written.includes(commentary.value);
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
                                <select value={commentary.value} onChange={(event: Event) => commentary.value = (event.target as HTMLSelectElement).value as Commentary}>
                                    <option value="live">{ui.replay.commentaries.live}</option>
                                    {files && NEW_COMMENTARIES.map(each => <option key={each} value={each}>{ui.replays.newCommentaries[each]}{written.includes(each) ? ` ✓` : ''}</option>)}
                                    <option value="none">{ui.replay.commentaries.none}</option>
                                </select>
                            </label>
                            {again && (
                                <label class="snookr-ui-replays__anew">
                                    <input type="checkbox" checked={anew.value} onChange={(event: Event) => anew.value = (event.target as HTMLInputElement).checked} />
                                    {ui.replays.anew}
                                </label>
                            )}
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
