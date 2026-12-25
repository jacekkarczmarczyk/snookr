import { Channel, invoke } from '@tauri-apps/api/core';
import { problemWords } from './claudeProgram';
import { appSettings } from './appSettings';
import type { ClaudeHost, ClaudeSession, SessionOptions } from './host';

/** The events of a session as src-tauri/src/claude.rs sends them */
type SessionEvent =
    | { type: 'line'; line: string }
    | { type: 'tool'; call: number; name: string; arguments: unknown }
    | { type: 'exit'; code: number | null; complaint: string };

/** The line that ends an answer (stream-json of Claude Code) */
interface ResultLine {
    type: 'result';
    is_error?: boolean;
    subtype?: string;
    result?: string;
}

function readResult(line: string): ResultLine | null {
    try {
        const message = JSON.parse(line) as { type?: string };
        return message.type === 'result' ? message as ResultLine : null;
    } catch {
        return null;
    }
}

let host: ClaudeHost | null = null;

/** Claude Code of the player, run by the desktop app: one for the page */
export function desktopHost(): ClaudeHost {
    return host ??= createHost();
}

function createHost(): ClaudeHost {
    // the sessions of the page before this one (loaded anew) have nobody to talk to
    const cleared = invoke('claude_stop_all').catch(() => undefined);
    return {
        async start({ model, effort, shortCache = false, instructions, tools, onTool, onAnswer, onExit }: SessionOptions): Promise<ClaudeSession> {
            await cleared;
            let stopped = false;
            const events = new Channel<SessionEvent>();
            events.onmessage = event => {
                if (stopped) {
                    return;
                }
                if (event.type === 'line') {
                    const result = readResult(event.line);
                    if (result) {
                        onAnswer({ text: result.result ?? '', error: result.is_error ? result.result || result.subtype || 'error' : null });
                    }
                } else if (event.type === 'tool') {
                    const args = typeof event.arguments === 'object' && event.arguments !== null ? event.arguments as Record<string, unknown> : {};
                    void onTool(event.name, args)
                        .catch((error: unknown) => ({ text: String(error), failed: true }))
                        .then(({ text, failed = false }) => invoke('claude_answer', { call: event.call, text, failed }));
                } else {
                    stopped = true;
                    onExit(event.complaint || `Claude Code: ${event.code ?? '?'}`);
                }
            };
            const session = await invoke<number>('claude_start', { options: { model, effort: effort ?? null, shortCache, program: appSettings.program, instructions, tools }, events })
                .catch((problem: unknown) => Promise.reject(new Error(problemWords(problem))));
            return {
                send(message) {
                    const line = JSON.stringify({ type: 'user', message: { role: 'user', content: message } });
                    // a session that has just ended says so by its exit
                    void invoke('claude_write', { session, line }).catch(() => undefined);
                },
                stop() {
                    stopped = true;
                    void invoke('claude_stop', { session });
                },
            };
        },
    };
}
