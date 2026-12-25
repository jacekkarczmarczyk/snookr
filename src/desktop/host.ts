/*
 * Claude run by the game itself (SNKR-182). A session is told things and answers; the tools it has are run by the page.
 * Who runs it (the desktop app, some day the network) is behind ClaudeHost.
 */

/** A tool as MCP has it */
export interface GameTool {
    name: string;
    description: string;
    inputSchema: Record<string, unknown>;
}

export interface ToolAnswer {
    text: string;
    failed?: boolean;
}

export interface SessionOptions {
    model: string;
    /** How hard it thinks; left out: as the model does by itself */
    effort?: string;
    /** Told something every few minutes at least: its cache is kept for 5 minutes, which costs less to write than an hour */
    shortCache?: boolean;
    instructions: string;
    tools: readonly GameTool[];
    onTool(name: string, args: Record<string, unknown>): Promise<ToolAnswer>;
    /** The answer to a message is over: its last words, or what went wrong */
    onAnswer(answer: { text: string; error: string | null }): void;
    /** The session is over and nobody stopped it: what it complains about */
    onExit(complaint: string): void;
}

export interface ClaudeSession {
    send(message: string): void;
    stop(): void;
}

export interface ClaudeHost {
    /** Rejects with the words for the players when Claude cannot be started */
    start(options: SessionOptions): Promise<ClaudeSession>;
}
