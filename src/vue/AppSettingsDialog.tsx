import { defineComponent, onMounted, reactive, ref, watch } from 'vue';
import { chooseProgram, claudeModels, findClaude, problemWords } from '../desktop/claudeProgram';
import type { ClaudeModel, InstalledClaude } from '../desktop/claudeProgram';
import { appSettings } from '../desktop/appSettings';
import { chooseReplayFolder, replaysFolder, showReplays } from '../replay/replayFiles';
import { checkUpdates, installUpdate, updates } from '../desktop/updates';
import { texts } from '../texts/i18n';
import { Bar } from './Bar';
import { closeOnBackdrop } from './closeOnBackdrop';
import { DialogTitle } from './DialogTitle';
import { RoundButton } from './RoundButton';
import { updateError } from './UpdateNotice';

/** The dialog is over the page: opened on the welcome screen and from the card of a trouble of Claude */
export const appSettingsDialog = reactive({ open: false });

/** The button of the settings of the app */
export const AppSettingsButton = defineComponent({
    name: 'AppSettingsButton',
    setup() {
        return () => (
            <RoundButton title={texts().ui.appSettings.title} onClick={() => appSettingsDialog.open = true}>
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none">
                    <circle cx="12" cy="12" r="5.5" />
                    <circle cx="12" cy="12" r="1.8" />
                    <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M5.6 18.4l2.2-2.2M16.2 7.8l2.2-2.2" />
                </svg>
            </RoundButton>
        );
    },
});

/**
 * The settings of the desktop app (SNKR-183): where Claude Code is, with what is wrong with it, and the models of each
 * player and of the commentator, the ones the account of the player has. They count at once, the models from the next match.
 */
export const AppSettingsDialog = defineComponent({
    name: 'AppSettingsDialog',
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
            const { program } = appSettings;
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
        watch(() => appSettings.program, () => void check());
        onMounted(() => {
            dialog.value?.showModal();
            void check();
        });

        const folder = ref('');
        const readFolder = async (): Promise<void> => {
            folder.value = await replaysFolder().catch(String);
        };
        watch(() => appSettings.replayFolder, () => void readFolder(), { immediate: true });
        const chooseFolder = async (): Promise<void> => {
            appSettings.replayFolder = await chooseReplayFolder() ?? appSettings.replayFolder;
        };

        const choose = async (): Promise<void> => {
            appSettings.program = await chooseProgram() ?? appSettings.program;
        };

        const updateStatus = (): string => {
            const words = texts().ui.updates;
            const { possible, error, state, release } = updates;
            return !possible ? words.never : state === 'installing' ? words.installing : error ? updateError(error) : release ? words.newer(release.version) : state === 'checking' ? words.checking : state === 'current' ? words.current : '';
        };

        const renderModels = (label: string, which: 'player1Model' | 'player2Model' | 'commentatorModel' | 'trainingModel') => {
            const { olderModels } = texts().ui.appSettings;
            const chosen = appSettings[which];
            const option = ({ value, name }: Pick<ClaudeModel, 'value' | 'name'>) => <option key={value} value={value}>{name}</option>;
            const older = models.value.filter(({ more }) => more);
            return (
                <label class="snookr-ui-sound-menu__voice snookr-ui-app-settings__model">
                    <span>{label}</span>
                    <select value={chosen} disabled={!models.value.length} onChange={(event: Event) => appSettings[which] = (event.target as HTMLSelectElement).value}>
                        {/* the one chosen before stays also when the account does not have it (or the list is not there yet) */}
                        {!models.value.some(({ value }) => value === chosen) && option({ value: chosen, name: chosen })}
                        {models.value.filter(({ more }) => !more).map(option)}
                        {older.length > 0 && <optgroup label={olderModels}>{older.map(option)}</optgroup>}
                    </select>
                </label>
            );
        };

        return () => {
            const { ui } = texts();
            const { appSettings: words, claude } = ui;
            const status = problem.value !== null ? 'wrong' : installed.value ? 'right' : 'waits';
            return (
                <dialog
                    ref={dialog}
                    class="snookr-ui-choice"
                    aria-label={words.title}
                    onClose={() => appSettingsDialog.open = false}
                    {...closeOnBackdrop(close)}
                >
                    <Bar class="snookr-ui-choice__panel snookr-ui-app-settings">
                        <DialogTitle title={words.title} onClose={close} />
                        <div class="snookr-ui-sound-menu__body">
                            <div class={['snookr-ui-app-settings__program', `snookr-ui-app-settings__program--${status}`]} aria-live="polite">
                                <span class="snookr-ui-app-settings__dot" aria-hidden="true" />
                                <div>
                                    <div>{problem.value ?? (installed.value ? `Claude Code ${installed.value.version}` : words.checking)}</div>
                                    <small>{installed.value?.path}</small>
                                </div>
                            </div>
                            <div class="snookr-ui-app-settings__buttons">
                                <button type="button" onClick={() => void choose()}>{words.chooseProgram}</button>
                                {appSettings.program !== null && <button type="button" onClick={() => appSettings.program = null}>{words.findProgram}</button>}
                                <button type="button" onClick={() => void check()}>{words.check}</button>
                            </div>
                            {renderModels(words.playerModel(1), 'player1Model')}
                            {renderModels(words.playerModel(2), 'player2Model')}
                            {renderModels(claude.commentator, 'commentatorModel')}
                            {renderModels(ui.training.title, 'trainingModel')}
                            <div class="snookr-ui-sound-menu__row">
                                <label>
                                    <input type="checkbox" checked={appSettings.saveTokens} onChange={(event: Event) => appSettings.saveTokens = (event.target as HTMLInputElement).checked} />
                                    {words.saveTokens}
                                </label>
                            </div>
                            <p class="snookr-ui-app-settings__note">{words.saveTokensNote}</p>
                            <p class="snookr-ui-app-settings__note">{words.modelsNote}</p>
                            <div class="snookr-ui-app-settings__part">
                                <div>{words.replays}</div>
                                <small>{folder.value}</small>
                            </div>
                            <div class="snookr-ui-app-settings__buttons">
                                <button type="button" onClick={() => void chooseFolder()}>{words.chooseFolder}</button>
                                {appSettings.replayFolder !== null && <button type="button" onClick={() => appSettings.replayFolder = null}>{words.usualFolder}</button>}
                                <button type="button" onClick={() => void showReplays()}>{words.showFolder}</button>
                            </div>
                            <div class="snookr-ui-sound-menu__row">
                                <label>
                                    <input type="checkbox" checked={appSettings.saveReplays} onChange={(event: Event) => appSettings.saveReplays = (event.target as HTMLInputElement).checked} />
                                    {words.saveReplays}
                                </label>
                            </div>
                            <div class="snookr-ui-app-settings__part snookr-ui-app-settings__part--update">
                                <div>
                                    <div>Snookr {updates.version}</div>
                                    <small aria-live="polite">{updateStatus()}</small>
                                </div>
                                {updates.release && (
                                    <div class="snookr-ui-app-settings__buttons">
                                        <button type="button" disabled={updates.state === 'installing'} onClick={() => void installUpdate()}>{ui.updates.install}</button>
                                    </div>
                                )}
                            </div>
                            {updates.possible && (
                                <div class="snookr-ui-sound-menu__row">
                                    <label>
                                        <input type="checkbox" checked={appSettings.updateCheck} onChange={(event: Event) => appSettings.updateCheck = (event.target as HTMLInputElement).checked} />
                                        {ui.updates.check}
                                    </label>
                                    <div class="snookr-ui-app-settings__buttons">
                                        <button type="button" disabled={updates.state === 'checking' || updates.state === 'installing'} onClick={() => void checkUpdates(true)}>{ui.updates.checkNow}</button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </Bar>
                </dialog>
            );
        };
    },
});
