import { createApp, watchEffect } from 'vue';
import { SnookrController } from './classes/SnookrController';
import { createSnookrRouter } from './router';
import { getLocale } from './texts/i18n';
import { SnookrUiApp } from './vue/SnookrUiApp';
import './snookr.css';

watchEffect(() => document.documentElement.lang = getLocale());

const controller = new SnookrController();

createApp(SnookrUiApp)
    .use(createSnookrRouter(controller))
    .mount('#app1');
