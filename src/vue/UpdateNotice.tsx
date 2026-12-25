import { defineComponent } from 'vue';
import { hideUpdate, installUpdate, updates } from '../desktop/updates';
import { texts } from '../texts/i18n';
import { Bar } from './Bar';

/** What went wrong with the update, in the words for the player */
export function updateError(error: string): string {
    const words = texts().ui.updates;
    return error === 'checksum' ? words.checksum : words.failed(error);
}

/** On the welcome screen of the app (SNKR-186): the card of a newer version, to install or hide */
export const UpdateNotice = defineComponent({
    name: 'UpdateNotice',
    setup() {
        return () => {
            const { release, state, error } = updates;
            if (!release) {
                return null;
            }
            const words = texts().ui.updates;
            const installing = state === 'installing';
            return (
                <aside class="snookr-ui-update" aria-live="polite">
                    <Bar class="snookr-ui-update__panel">
                        <div class="snookr-ui-update__title snookr-ui-gold">{words.newer(release.version)}</div>
                        <p class="snookr-ui-app-settings__note">{installing ? words.installing : words.yours(updates.version)}</p>
                        {error && <p class="snookr-ui-replays__error" role="alert">{updateError(error)}</p>}
                        <div class="snookr-ui-app-settings__buttons">
                            <button type="button" disabled={installing} onClick={() => void installUpdate()}>{words.install}</button>
                            <button type="button" disabled={installing} onClick={hideUpdate}>{words.hide}</button>
                        </div>
                    </Bar>
                </aside>
            );
        };
    },
});
