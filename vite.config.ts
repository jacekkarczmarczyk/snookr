import vueJsx from '@vitejs/plugin-vue-jsx';
import { configDefaults, defineConfig } from 'vitest/config';
import { claudeBridge } from './vite/claudeBridge';

export default defineConfig({
    // absolute: the game pages have nested addresses (/game/snooker/regular)
    base: '/',
    // the bridge for a player outside of the page (Claude), only in the dev server
    plugins: [vueJsx(), claudeBridge()],
    test: {
        // worktrees and local tools of Claude Code: other branches, not this one
        exclude: [...configDefaults.exclude, '.claude/**'],
    },
});
