import vueJsx from '@vitejs/plugin-vue-jsx';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
    // absolute: the game pages have nested addresses (/game/snooker/regular)
    base: '/',
    plugins: [vueJsx()],
    test: {
        // worktrees and local tools of Claude Code: other branches, not this one
        exclude: [...configDefaults.exclude, '.claude/**'],
    },
});
