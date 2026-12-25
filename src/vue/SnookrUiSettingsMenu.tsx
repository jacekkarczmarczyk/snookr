import { defineComponent, nextTick, ref } from 'vue';
import { COMMENTARY_VIEWS, displaySettings, THINKING } from '../classes/displaySettings';
import type { CommentaryView, Thinking } from '../classes/displaySettings';
import { getLocale, LOCALE_NAMES, LOCALES, setLocale, texts } from '../texts/i18n';
import type { Locale } from '../texts/i18n';
import { physicsPanel } from './physicsPanel';
import { SnookrUiBar } from './SnookrUiBar';
import { SnookrUiRoundButton } from './SnookrUiRoundButton';
import { SnookrUiThoughtPreview } from './SnookrUiThoughtPreview';

/**
 * The button of the settings of the game with their dialog over the table (SNKR-164): how Claude shows the shots it
 * thinks about, whether its plan is drawn, and the same looks for the shot a human aims (SNKR-170),
 * and what is seen while a commentator draws (SNKR-158); the language too; from here the panel
 * of the physics opens (SNKR-190). They count at once. Escape, the backdrop or the button close it.
 */
export const SnookrUiSettingsMenu = defineComponent({
    name: 'SnookrUiSettingsMenu',
    setup() {
        const open = ref(false);
        const dialog = ref<HTMLDialogElement | null>(null);
        const show = async (): Promise<void> => {
            open.value = true;
            await nextTick();
            dialog.value?.showModal();
        };
        const close = (): void => {
            dialog.value?.close();
            open.value = false;
        };

        const looks = (label: string, chosen: Thinking, choose: (thinking: Thinking) => void) => (
            <label class="snookr-ui-sound-menu__voice">
                <span>{label}</span>
                <select value={chosen} onChange={(event: Event) => choose((event.target as HTMLSelectElement).value as Thinking)}>
                    {/* the previews in the open list only: the closed select, and a browser without the customizable one, show the text */}
                    {THINKING.map(each => (
                        <option key={each} value={each}>
                            <SnookrUiThoughtPreview thinking={each} />
                            {texts().ui.settings.thinkingLooks[each]}
                        </option>
                    ))}
                </select>
            </label>
        );

        return () => {
            const { language, settings, physics } = texts().ui;
            return (
                <div class="snookr-ui-sound-menu">
                    <SnookrUiRoundButton title={settings.title} onClick={() => void show()}>
                        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none">
                            <path d="M4 7h7M17 7h3M4 17h3M13 17h7" />
                            <circle cx="14" cy="7" r="2.6" />
                            <circle cx="10" cy="17" r="2.6" />
                        </svg>
                    </SnookrUiRoundButton>
                    {open.value && (
                        <dialog
                            ref={dialog}
                            class="snookr-ui-choice"
                            aria-label={settings.title}
                            onClose={() => open.value = false}
                            // a click on the backdrop (the dialog itself, outside of its panel) closes it
                            onClick={(event: MouseEvent) => event.target === dialog.value && close()}
                        >
                            <SnookrUiBar class="snookr-ui-choice__panel">
                                <div class="snookr-ui-choice__title snookr-ui-gold">{settings.title}</div>
                                <div class="snookr-ui-sound-menu__body">
                                    <label class="snookr-ui-sound-menu__voice">
                                        <span>{language}</span>
                                        <select value={getLocale()} onChange={(event: Event) => setLocale((event.target as HTMLSelectElement).value as Locale)}>
                                            {LOCALES.map(each => <option key={each} value={each} lang={each}>{LOCALE_NAMES[each]}</option>)}
                                        </select>
                                    </label>
                                    {looks(settings.thinking, displaySettings.thinking, thinking => displaySettings.thinking = thinking)}
                                    <div class="snookr-ui-sound-menu__row">
                                        <label>
                                            <input type="checkbox" checked={displaySettings.plan} onChange={(event: Event) => displaySettings.plan = (event.target as HTMLInputElement).checked} />
                                            {settings.plan}
                                        </label>
                                    </div>
                                    {looks(settings.aiming, displaySettings.aiming, aiming => displaySettings.aiming = aiming)}
                                    <fieldset class="snookr-ui-sound-menu__group" disabled={displaySettings.aiming === 'off'}>
                                        <div class="snookr-ui-sound-menu__row">
                                            <label>
                                                <input type="checkbox" checked={displaySettings.aimingHeld} onChange={(event: Event) => displaySettings.aimingHeld = (event.target as HTMLInputElement).checked} />
                                                {settings.aimingHeld}
                                            </label>
                                        </div>
                                    </fieldset>
                                    <label class="snookr-ui-sound-menu__voice">
                                        <span>{settings.commentary}</span>
                                        <select value={displaySettings.commentary} onChange={(event: Event) => displaySettings.commentary = (event.target as HTMLSelectElement).value as CommentaryView}>
                                            {COMMENTARY_VIEWS.map(each => <option key={each} value={each}>{settings.commentaryViews[each]}</option>)}
                                        </select>
                                    </label>
                                </div>
                                <div class="snookr-ui-choice__options">
                                    <button
                                        type="button"
                                        class="snookr-ui-choice__option snookr-ui-sound-menu__close"
                                        onClick={() => {
                                            close();
                                            physicsPanel.open = true;
                                        }}
                                    >
                                        {physics.open}
                                    </button>
                                    <button type="button" class="snookr-ui-choice__option snookr-ui-sound-menu__close" onClick={close}>{settings.close}</button>
                                </div>
                            </SnookrUiBar>
                        </dialog>
                    )}
                </div>
            );
        };
    },
});
