import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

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
            'no-restricted-imports': ['error', { patterns: [{ regex: '(^|/)rules/(?!testing$)', message: 'Import the rules module from its index (rules/testing for the tests).' }] }],
        },
    },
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
