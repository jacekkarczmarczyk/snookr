import { isTauri } from '@tauri-apps/api/core';
import { createApp } from 'vue';
import { GameRecorder } from './classes/gameRecord';
import { HUMAN } from './classes/seats';
import { SnookrController } from './classes/SnookrController';
import { settingsFile } from './claude/app/claudeProgram';
import { keepSettings } from './claude/app/appSettings';
import { saveMatches } from './claude/app/replayFiles';
import { startUpdates } from './claude/app/updates';
import { connectGame, findConnection } from './claude/bridge';
import { CLAUDE_API } from './claude/claudeView';
import { SnookrPlayerApi } from './claude/SnookrPlayerApi';
import { createSnookrRouter } from './router';
import { initFullScreen } from './vue/fullScreen';
import { disciplineOf } from './vue/lastGame';
import { gameLocation } from './vue/snookrGames';
import { SnookrUiApp } from './vue/SnookrUiApp';
import './snookr.css';

initFullScreen();
if (isTauri()) {
    await keepSettings(settingsFile);
    // the game does not wait for the network
    startUpdates().catch((error: unknown) => console.warn('Snookr: the updates:', error));
}
const controller = new SnookrController();
const router = createSnookrRouter(controller);

const connection = findConnection();
if (connection) {
    // the game for a player outside of the page (Claude), from the console or through the connection
    // the games are recorded for the tests (SNKR-61): what happened, shot by shot, kept in localStorage
    const recorder = new GameRecorder(controller, localStorage);
    if (isTauri()) {
        saveMatches(recorder);
    }
    window.snookr = new SnookrPlayerApi(controller, recorder);
    // a record played again opens its game, the players humans: nobody plays during the replay
    window.snookr.setGameOpener(async position => {
        const discipline = disciplineOf(position.game);
        if (discipline) {
            await router.push(gameLocation(discipline, position.game, position.reds, position.table, position.rules, undefined, [HUMAN, HUMAN]));
        }
    });
    connectGame(window.snookr, connection);
}

const app = createApp(SnookrUiApp).use(router);
if (window.snookr) {
    // the voice of the commentator (SnookrUiCommentator), the replay of the records (SnookrUiReplay)
    app.provide(CLAUDE_API, window.snookr);
}
app.mount('#app1');
