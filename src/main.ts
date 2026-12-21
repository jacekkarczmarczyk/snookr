import { createApp } from 'vue';
import { SnookrController } from './classes/SnookrController';
import { SnookrUiApp } from './vue/SnookrUiApp';
import './snookr.css';

const controller = new SnookrController();

createApp(SnookrUiApp, {
    gameId: controller.getGameId(),
    gameState: controller.getGameState(),
    onStart: controller.startMatch.bind(controller),
    onMenu: controller.showWelcome.bind(controller),
    onChoose: controller.choose.bind(controller),
    onConcede: controller.concede.bind(controller),
}).mount('#app1');
