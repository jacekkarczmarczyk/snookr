#!/usr/bin/env node
// A clean Claude Code session that only plays Snookr (SNKR-104): the plugin of plugins/snookr loaded for the session,
// its agent player as the main thread, allowed only the commands of the game (node scripts/claude.mjs), the monitors
// and reading. The words of the card "Connect Claude" of the game are the first prompt. With --commentator the agent is
// the commentator of the match (SNKR-158): another session next to the one that plays.
//
//   pnpm claude:play "Zagraj w Snookr na porcie 5173 za gracza 2 (Claude, poziom pro)."
//   pnpm claude:commentate "Komentuj mecz w Snookr na porcie 5173."
//   pnpm claude:play --model sonnet "…"            the model of the session (else the default one of Claude Code)

import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const modelAt = args.indexOf('--model');
const model = modelAt >= 0 ? args.splice(modelAt, 2)[1] : undefined;
const commentatorAt = args.indexOf('--commentator');
const agent = commentatorAt >= 0 && args.splice(commentatorAt, 1) ? 'commentator' : 'player';
const words = args.join(' ').trim();

// the words first: --allowedTools takes all the values after it
const claude = [
    ...(words ? [words] : []),
    '--plugin-dir', join(root, 'plugins', 'snookr'),
    '--agent', `snookr:${agent}`,
    ...(model ? ['--model', model] : []),
    '--allowedTools', 'Bash(node scripts/claude.mjs:*)', 'Monitor', 'Read', 'TaskStop',
];

const child = spawn('claude', claude, { cwd: root, stdio: 'inherit' });
child.on('error', error => {
    console.error(`claude cannot be started (${error.message}): is Claude Code installed and on the PATH?`);
    process.exit(1);
});
child.on('exit', code => process.exit(code ?? 0));
