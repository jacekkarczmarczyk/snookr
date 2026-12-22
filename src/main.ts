import { createApp } from 'vue';
import { SnookrController } from './classes/SnookrController';
import { connectBridge } from './claude/bridge';
import { SnookrPlayerApi } from './claude/SnookrPlayerApi';
import { createSnookrRouter } from './router';
import { SnookrUiApp } from './vue/SnookrUiApp';
import './snookr.css';

const controller = new SnookrController();

if (import.meta.env.DEV) {
    // the game for a player outside of the page (Claude), from the console or through the dev server
    window.snookr = new SnookrPlayerApi(controller);
    connectBridge(window.snookr);
}

createApp(SnookrUiApp)
    .use(createSnookrRouter(controller))
    .mount('#app1');
