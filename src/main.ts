import { createApp } from 'vue';
import { SnookrController } from './classes/SnookrController';
import { createSnookrRouter } from './router';
import { SnookrUiApp } from './vue/SnookrUiApp';
import './snookr.css';

const controller = new SnookrController();

createApp(SnookrUiApp)
    .use(createSnookrRouter(controller))
    .mount('#app1');
