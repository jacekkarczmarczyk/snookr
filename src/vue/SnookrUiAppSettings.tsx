import { defineComponent, onMounted, reactive, ref, watch } from 'vue';
import { chooseProgram, claudeModels, findClaude, problemWords } from '../claude/app/claudeProgram';
import type { ClaudeModel, InstalledClaude } from '../claude/app/claudeProgram';
import { claudeSettings } from '../claude/app/claudeSettings';
import { texts } from '../texts/i18n';
import { SnookrUiBar } from './SnookrUiBar';
import { SnookrUiRoundButton } from './SnookrUiRoundButton';

/** The dialog is over the page: opened on the welcome screen and from the card of a trouble of Claude */
export const appSettingsDialog = reactive({ open: false });

/** The button of the settings of the app */
export const SnookrUiAppSettingsButton = defineComponent({
    name: 'SnookrUiAppSettingsButton',
    setup() {
        return () => (
            <SnookrUiRoundButton title={texts().ui.appSettings.title} onClick={() => appSettingsDialog.open = true}>
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none">
                    <circle cx="12" cy="12" r="5.5" />
                    <circle cx="12" cy="12" r="1.8" />
                    <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M5.6 18.4l2.2-2.2M16.2 7.8l2.2-2.2" />
                </svg>
            </SnookrUiRoundButton>
        );
    },
});

/**
 * The settings of the desktop app (SNKR-183): where Claude Code is, with what is wrong with it, and the models of the
 * players and of the commentator, the ones the account of the player has. They count at once, the models from the next match.
 */
export const SnookrUiAppSettings = defineComponent({
    name: 'SnookrUiAppSettings',
    setup() {
        const dialog = ref<HTMLDialogElement | null>(null);
        const close = (): void => {
            dialog.value?.close();
            appSettingsDialog.open = false;
        };

        const installed = ref<InstalledClaude | null>(null);
        const problem = ref<string | null>(null);
        const models = ref<ClaudeModel[]>([]);
        let checks = 0;
        const check = async (): Promise<void> => {
            const now = ++checks;
            const { program } = claudeSettings;
            installed.value = null;
            problem.value = null;
            models.value = [];
            try {
                const found = await findClaude(program);
                const its = now === checks ? await claudeModels(program) : [];
                if (now === checks) {
                    installed.value = found;
                    models.value = its;
                }
            } catch (error) {
                if (now === checks) {
                    problem.value = problemWords(error);
                }
            }
        };
        watch(() => claudeSettings.program, () => void check());
        onMounted(() => {
            dialog.value?.showModal();
            void check();
        });

        const choose = async (): Promise<void> => {
            claudeSettings.program = await chooseProgram() ?? claudeSettings.program;
        };

        const renderModels = (label: string, which: 'playerModel' | 'commentatorModel') => {
            const { olderModels } = texts().ui.appSettings;
            const chosen = claudeSettings[which];
            const option = ({ value, name }: Pick<ClaudeModel, 'value' | 'name'>) => <option key={value} value={value}>{name}</option>;
            const older = models.value.filter(({ more }) => more);
            return (
                <label class="snookr-ui-sound-menu__voice snookr-ui-app-settings__model">
                    <span>{label}</span>
                    <select value={chosen} disabled={!models.value.length} onChange={(event: Event) => claudeSettings[which] = (event.target as HTMLSelectElement).value}>
                        {/* the one chosen before stays also when the account does not have it (or the list is not there yet) */}
                        {!models.value.some(({ value }) => value === chosen) && option({ value: chosen, name: chosen })}
                        {models.value.filter(({ more }) => !more).map(option)}
                        {older.length > 0 && <optgroup label={olderModels}>{older.map(option)}</optgroup>}
                    </select>
                </label>
            );
        };

        return () => {
            const { appSettings, claude } = texts().ui;
            const status = problem.value !== null ? 'wrong' : installed.value ? 'right' : 'waits';
            return (
                <dialog
                    ref={dialog}
                    class="snookr-ui-choice"
                    aria-label={appSettings.title}
                    onClose={() => appSettingsDialog.open = false}
                    // a click on the backdrop (the dialog itself, outside of its panel) closes it
                    onClick={(event: MouseEvent) => event.target === dialog.value && close()}
                >
                    <SnookrUiBar class="snookr-ui-choice__panel snookr-ui-app-settings">
                        <div class="snookr-ui-choice__title snookr-ui-gold">{appSettings.title}</div>
                        <div class="snookr-ui-sound-menu__body">
                            <div class={['snookr-ui-app-settings__program', `snookr-ui-app-settings__program--${status}`]} aria-live="polite">
                                <span class="snookr-ui-app-settings__dot" aria-hidden="true" />
                                <div>
                                    <div>{problem.value ?? (installed.value ? `Claude Code ${installed.value.version}` : appSettings.checking)}</div>
                                    <small>{installed.value?.path}</small>
                                </div>
                            </div>
                            <div class="snookr-ui-app-settings__buttons">
                                <button type="button" onClick={() => void choose()}>{appSettings.chooseProgram}</button>
                                {claudeSettings.program !== null && <button type="button" onClick={() => claudeSettings.program = null}>{appSettings.findProgram}</button>}
                                <button type="button" onClick={() => void check()}>{appSettings.check}</button>
                            </div>
                            {renderModels(appSettings.playerModel, 'playerModel')}
                            {renderModels(claude.commentator, 'commentatorModel')}
                            <p class="snookr-ui-app-settings__note">{appSettings.modelsNote}</p>
                        </div>
                        <div class="snookr-ui-choice__options">
                            <button type="button" class="snookr-ui-choice__option snookr-ui-sound-menu__close" onClick={close}>{texts().ui.settings.close}</button>
                        </div>
                    </SnookrUiBar>
                </dialog>
            );
        };
    },
});
