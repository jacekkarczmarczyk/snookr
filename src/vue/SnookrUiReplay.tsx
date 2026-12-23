import { defineComponent, inject, onBeforeUnmount, onMounted, ref } from 'vue';
import { CLAUDE_API } from '../claude/claudeView';
import { texts } from '../texts/i18n';
import { SnookrUiBar } from './SnookrUiBar';

/** How long the message of a record that cannot be played stays (ms) */
const ERROR_TIME = 8000;

/** A key typed into a field of a form, not to the replay */
function typing(target: EventTarget | null): boolean {
    return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || (target instanceof HTMLElement && target.isContentEditable);
}

/**
 * A record played again (SNKR-61, the dev build): Ctrl+O opens the file of a record (from `record ID --out`, or a
 * match of the series), the page goes to its game and plays it again; over the top of the page how far it is, the
 * pause (also the space bar) and the end (Esc).
 */
export const SnookrUiReplay = defineComponent({
    name: 'SnookrUiReplay',
    setup() {
        const api = inject(CLAUDE_API, null);
        const input = ref<HTMLInputElement | null>(null);
        const error = ref<string | null>(null);
        let errorTimer: ReturnType<typeof setTimeout> | undefined;

        const showError = (message: string): void => {
            error.value = texts().ui.replay.failed(message);
            clearTimeout(errorTimer);
            errorTimer = setTimeout(() => error.value = null, ERROR_TIME);
        };

        const open = async (file: File): Promise<void> => {
            let data: unknown;
            try {
                data = JSON.parse(await file.text());
            } catch {
                showError(`${file.name}: not JSON`);
                return;
            }
            const result = await api!.openReplay({ record: data });
            if (!result.ok) {
                showError(result.error);
            } else {
                error.value = null;
            }
        };

        const keydown = (event: KeyboardEvent): void => {
            if (event.code === 'KeyO' && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) {
                // not the dialog of the browser
                event.preventDefault();
                input.value?.click();
                return;
            }
            if (!api?.replayState() || typing(event.target) || (event.code !== 'Space' && event.code !== 'Escape')) {
                return;
            }
            // not to the game (and not a click of the focused button)
            event.preventDefault();
            event.stopPropagation();
            if (!event.repeat) {
                api.replayControl(event.code === 'Space' ? 'toggle' : 'stop');
            }
        };

        onMounted(() => window.addEventListener('keydown', keydown, true));
        onBeforeUnmount(() => {
            window.removeEventListener('keydown', keydown, true);
            clearTimeout(errorTimer);
        });

        return () => {
            if (!api) {
                return null;
            }
            const replay = api.replayState();
            const words = texts().ui.replay;
            return (
                <>
                    <input
                        ref={input}
                        type="file"
                        accept=".json,application/json"
                        hidden
                        onChange={(event: Event) => {
                            const target = event.target as HTMLInputElement;
                            const file = target.files?.[0];
                            // the same file may be chosen again
                            target.value = '';
                            if (file) {
                                void open(file);
                            }
                        }}
                    />
                    {(replay || error.value) && (
                        <aside class="snookr-ui-replay" aria-live="polite">
                            <SnookrUiBar class="snookr-ui-replay__panel">
                                {replay && (
                                    <div class="snookr-ui-replay__row">
                                        <span class="snookr-ui-replay__title snookr-ui-gold">{words.title(replay.shot, replay.shots)}</span>
                                        <span class="snookr-ui-replay__note">{words.commentaries[replay.commentary]}</span>
                                        <button type="button" class="snookr-ui-gold-button snookr-ui-replay__button" onClick={() => api.replayControl('toggle')}>
                                            {replay.paused ? `▶ ${words.resume}` : `❚❚ ${words.pause}`}
                                        </button>
                                        <button type="button" class="snookr-ui-replay__stop" onClick={() => api.replayControl('stop')}>■ {words.stop}</button>
                                    </div>
                                )}
                                {replay && <p class="snookr-ui-replay__keys">{words.keys}</p>}
                                {replay?.otherPhysics && <p class="snookr-ui-replay__warning">{words.otherPhysics}</p>}
                                {error.value && <p class="snookr-ui-replay__warning">{error.value}</p>}
                            </SnookrUiBar>
                        </aside>
                    )}
                </>
            );
        };
    },
});
