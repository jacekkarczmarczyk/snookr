import { createApp } from 'vue';
import { SnookrController } from './classes/SnookrController';
import { SnookrUiApp } from './vue/SnookrUiApp';
import './snookr.css';

const controller = new SnookrController(['Robertson', 'O\'Sullivan']);

createApp(SnookrUiApp, {
    gameId: controller.getGameId(),
    gameState: controller.getGameState(),
}).mount('#app1');
