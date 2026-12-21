import vueJsx from '@vitejs/plugin-vue-jsx';
import { defineConfig } from 'vite';

export default defineConfig({
    // absolute: the game pages have nested addresses (/game/snooker/regular)
    base: '/',
    plugins: [vueJsx()],
});
