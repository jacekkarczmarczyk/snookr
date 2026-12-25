import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const RULES_BY_INDEX = { regex: '(^|/)rules/(?!testing$)', message: 'Import the rules module from its index (rules/testing for the tests).' };

/**
 * Which modules (the folders of src) each module may use, from those that use nothing up; no module uses one below it
 * in this list, so there are no cycles. src/README.md tells what is in them. rules and drawing have stricter borders
 * of their own below; main.ts and router.ts put everything together.
 */
const MODULES = {
    math: [],
    bridge: [],
    players: [],
    physics: ['math', 'rules'],
    table: ['math', 'physics', 'rules', 'drawing'],
    texts: ['physics', 'table', 'rules', 'drawing'],
    api: ['players', 'rules', 'drawing'],
    shots: ['math', 'physics', 'table', 'api', 'rules', 'drawing'],
    sound: ['physics', 'shots', 'api', 'rules'],
    desktop: ['texts'],
    commentary: ['shots', 'api', 'texts', 'desktop', 'drawing'],
    match: ['math', 'physics', 'table', 'shots', 'players', 'sound', 'texts', 'rules', 'drawing'],
    replay: ['math', 'physics', 'table', 'shots', 'players', 'match', 'commentary', 'desktop', 'api', 'texts', 'rules'],
    claude: ['math', 'physics', 'table', 'shots', 'players', 'match', 'commentary', 'replay', 'desktop', 'api', 'bridge', 'texts', 'rules', 'drawing'],
    vue: ['math', 'physics', 'table', 'shots', 'players', 'sound', 'match', 'commentary', 'replay', 'desktop', 'claude', 'api', 'texts', 'rules', 'drawing'],
};

export default defineConfig(
    // .claude: worktrees (other branches) and local tools of Claude Code
    { ignores: ['dist/', 'public/', 'mocks/', '.claude/', 'src-tauri/'] },
    js.configs.recommended,
    tseslint.configs.recommended,
    {
        files: ['**/*.{ts,tsx}'],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'module',
            globals: globals.browser,
            parserOptions: {
                ecmaFeatures: { jsx: true },
            },
        },
        rules: {
            '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
        },
    },
    // the rules module does not depend on the game (or on any package): it can be published as a library
    {
        files: ['src/rules/*.ts'],
        rules: {
            'no-restricted-imports': ['error', { patterns: [{ regex: '^(?!\\./|vitest$)', message: 'The rules module imports only its own files.' }] }],
        },
    },
    {
        files: ['src/rules/*/*.ts'],
        rules: {
            'no-restricted-imports': ['error', { patterns: [{ regex: '^(?!\\./|\\.\\./(?!\\.\\.)|vitest$)', message: 'The rules module imports only its own files.' }] }],
        },
    },
    {
        files: ['src/rules/**/*.ts'],
        rules: {
            'no-restricted-syntax': ['error', { selector: 'Identifier[name=/^Snookr/]', message: 'The rules module does not use the names of the game.' }],
        },
    },
    // the game uses the rules module through its index (and the helpers of its tests)
    {
        files: ['src/**/*.{ts,tsx}'],
        ignores: ['src/rules/**'],
        rules: {
            'no-restricted-imports': ['error', { patterns: [RULES_BY_INDEX] }],
        },
    },
    // the borders of the modules; the tests may set up what they need
    ...Object.entries(MODULES).map(([module, uses]) => ({
        files: [`src/${module}/**/*.{ts,tsx}`],
        ignores: ['**/*.test.{ts,tsx}', '**/testing.ts'],
        rules: {
            'no-restricted-imports': ['error', { patterns: [
                RULES_BY_INDEX,
                {
                    regex: `^(\\.\\./)+(?!\\.\\./)(?!(${[module, 'publicUrl', ...uses].join('|')})(/|$)|${module === 'claude' ? '[^/]*$|' : ''}scripts/|\\.claude/)`,
                    message: `The module ${module} uses only: ${uses.join(', ') || 'nothing'} (src/README.md).`,
                },
            ] }],
        },
    })),
    // the drawing module too: only plain data in, nothing of the game (physics, rules) or of any package
    {
        files: ['src/drawing/**/*.ts'],
        rules: {
            'no-restricted-imports': ['error', { patterns: [{ regex: '^(?!\\./|vitest$)', message: 'The drawing module imports only its own files.' }] }],
            'no-restricted-syntax': ['error', { selector: 'Identifier[name=/^Snookr/]', message: 'The drawing module does not use the names of the game.' }],
        },
    },
    {
        files: ['eslint.config.js', 'scripts/**/*.mjs'],
        languageOptions: {
            globals: globals.node,
        },
    },
);
