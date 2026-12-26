import vueJsx from '@vitejs/plugin-vue-jsx';
import { configDefaults, defineConfig } from 'vitest/config';
import { claudeBridge } from './vite/claudeBridge';

export default defineConfig({
    // absolute: the game pages have nested addresses (/game/snooker/regular)
    base: '/',
    // the bridge for a player outside of the page (Claude), only in the dev server; the page: src/claude/bridge.ts
    // (a shot answers when the cue strikes, after the tries of the cue and the feathering, SNKR-76)
    plugins: [
        vueJsx(),
        claudeBridge({ name: 'snookr', page: 'the game', slowCommands: { shoot: 30000, replay: 20000 } }),
        // the training of the user, when they let Claude in (SNKR-233): src/claude/trainingConnection.ts
        claudeBridge({ name: 'snookr-training', path: '/__training', page: 'the training', slowCommands: { shoot: 60000 } }),
        {
            // a change of a mock would reload every open page, the game too: the mock is reloaded by hand (F5)
            name: 'snookr-local-files',
            hotUpdate: ({ file }) => file.includes('/.claude/local/') ? [] : undefined,
        },
    ],
    // the desktop app: its build writes there thousands of files, some of them locked
    server: { watch: { ignored: ['**/src-tauri/**'] } },
    test: {
        // worktrees and local tools of Claude Code: other branches, not this one
        exclude: [...configDefaults.exclude, '.claude/**'],
    },
});
