import { isTauri } from '@tauri-apps/api/core';
import { createApp } from 'vue';
import { GameRecorder } from './match/gameRecord';
import { HUMAN } from './players/seats';
import { GameController } from './match/GameController';
import { settingsFile } from './desktop/claudeProgram';
import { appSettings, keepSettings } from './desktop/appSettings';
import { desktopHost } from './desktop/desktopHost';
import { saveMatches } from './replay/replayFiles';
import { startUpdates } from './desktop/updates';
import { desktopTrainingLink } from './desktop/trainingLink';
import { connectGame, findConnection } from './claude/bridge';
import { commentatorLevel } from './sound/soundSettings';
import { CLAUDE_API } from './claude/claudeView';
import { PlayerApi } from './claude/PlayerApi';
import { TrainingClaude } from './claude/app/TrainingClaude';
import { AskedShots } from './claude/AskedShots';
import { searchInWorkers } from './claude/searchShots';
import { TrainingApi } from './claude/TrainingApi';
import { devTrainingLink, TRAINING_CLAUDE, trainingConnection } from './claude/trainingConnection';
import { createSnookrRouter } from './router';
import { initFullScreen } from './vue/fullScreen';
import { disciplineOf } from './vue/lastGame';
import { gameLocation, trainingLocation } from './vue/gameChoices';
import { App } from './vue/App';
import { normalizeReds, normalizeRules, normalizeTable } from './table/disciplines';
import './vue/styles/index.css';

initFullScreen();
if (isTauri()) {
    await keepSettings(settingsFile);
    // the game does not wait for the network
    startUpdates().catch((error: unknown) => console.warn('Snookr: the updates:', error));
}
const controller = new GameController();
const router = createSnookrRouter(controller);

const connection = findConnection(() => commentatorLevel() > 0);
if (connection) {
    // the game for a player outside of the page (Claude), from the console or through the connection
    // the games are recorded for the tests (SNKR-61): what happened, shot by shot, kept in localStorage
    const recorder = new GameRecorder(controller, localStorage);
    if (isTauri()) {
        saveMatches(recorder);
    }
    window.snookr = new PlayerApi(controller, recorder);
    // a record played again opens its game, the players humans: nobody plays during the replay
    window.snookr.setGameOpener(async position => {
        const discipline = disciplineOf(position.game);
        if (discipline) {
            await router.push(gameLocation(discipline, position.game, position.reds, position.table, position.rules, undefined, [HUMAN, HUMAN]));
        }
    });
    connectGame(window.snookr, connection);
}

const app = createApp(App).use(router);
if (window.snookr) {
    // the voice of the commentator (CommentatorVoice), the replay of the records (ReplayBar)
    app.provide(CLAUDE_API, window.snookr);
    // the training for Claude (SNKR-233): through the dev server when it serves the page, also in the desktop app, else
    // through the app itself
    const link = import.meta.hot ? devTrainingLink(import.meta.hot) : isTauri() ? desktopTrainingLink() : null;
    if (link) {
        const trainingApi = new TrainingApi(controller, window.snookr.tryShot.bind(window.snookr), async ({ game, rules, table, reds }) => {
            const discipline = disciplineOf(game);
            if (discipline) {
                const variant = normalizeRules(game, rules);
                await router.push(trainingLocation(discipline, game, normalizeReds(game, reds), normalizeTable(game, table, variant), variant));
            }
            return discipline !== null;
        }, searchInWorkers());
        new AskedShots(controller, trainingApi, isTauri() ? new TrainingClaude(desktopHost(), trainingApi, () => appSettings.trainingModel) : null);
        app.provide(TRAINING_CLAUDE, trainingConnection(link, trainingApi.handlers()));
    }
}
app.mount('#app1');
