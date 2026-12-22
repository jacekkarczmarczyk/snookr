import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
    { ignores: ['dist/', 'public/', 'mocks/', 'src/games/'] },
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
    {
        files: ['eslint.config.js'],
        languageOptions: {
            globals: globals.node,
        },
    },
);
