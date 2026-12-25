import { defineComponent, ref, watch } from 'vue';
import type { PropType } from 'vue';
import { hideUpdate, installUpdate, updates } from '../claude/app/updates';
import type { Release } from '../claude/app/updates';
import { texts } from '../texts/i18n';
import { SnookrUiBar } from './SnookrUiBar';

/** What went wrong with the update, in the words for the player */
export function updateError(error: string): string {
    const words = texts().ui.updates;
    return error === 'checksum' ? words.checksum : words.failed(error);
}

/** The notes of a release: the headings and the lists its Markdown is made of (cliff.toml) */
const SnookrUiReleaseNotes = defineComponent({
    name: 'SnookrUiReleaseNotes',
    props: {
        release: { type: Object as PropType<Release>, required: true },
    },
    setup(props) {
        return () => (
            <div class="snookr-ui-update__notes">
                {props.release.notes.split('\n').map(line => line.trim()).filter(Boolean).map((line, index) => line.startsWith('#')
                    ? <h3 key={index}>{line.replace(/^#+\s*/, '')}</h3>
                    : <p key={index} class={{ 'is-item': /^[-*] /.test(line) }}>{line.replace(/^[-*] /, '')}</p>)}
            </div>
        );
    },
});

/**
 * On the welcome screen of the app (SNKR-186): the card of a newer version, to install, read about or hide, and once
 * after an update what is new in it.
 */
export const SnookrUiUpdate = defineComponent({
    name: 'SnookrUiUpdate',
    setup() {
        const reading = ref(false);
        watch(() => updates.release, () => reading.value = false);
        return () => {
            const { news, release, state, error } = updates;
            const shown = news ?? release;
            if (!shown) {
                return null;
            }
            const words = texts().ui.updates;
            const installing = state === 'installing';
            return (
                <aside class="snookr-ui-update" aria-live="polite">
                    <SnookrUiBar class="snookr-ui-update__panel">
                        <div class="snookr-ui-update__title snookr-ui-gold">{news ? words.news(news.version) : words.newer(shown.version)}</div>
                        {!news && <p class="snookr-ui-app-settings__note">{installing ? words.installing : words.yours(updates.version)}</p>}
                        {(news || reading.value) && <SnookrUiReleaseNotes release={shown} />}
                        {error && <p class="snookr-ui-replays__error" role="alert">{updateError(error)}</p>}
                        <div class="snookr-ui-app-settings__buttons">
                            {news
                                ? <button type="button" onClick={() => updates.news = null}>{texts().ui.settings.close}</button>
                                : (
                                    <>
                                        <button type="button" disabled={installing} onClick={() => void installUpdate()}>{words.install}</button>
                                        {!reading.value && release?.notes && <button type="button" onClick={() => reading.value = true}>{words.read}</button>}
                                        <button type="button" disabled={installing} onClick={hideUpdate}>{words.hide}</button>
                                    </>
                                )}
                        </div>
                    </SnookrUiBar>
                </aside>
            );
        };
    },
});
