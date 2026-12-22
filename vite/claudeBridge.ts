import type { Connect, NormalizedHotChannelClient, Plugin } from 'vite';
import { ClaudeBridgeCore } from './claudeBridgeCore';
import type { BridgeAnswer, BridgeCommand } from './claudeBridgeCore';

/** What the bridge uses of the request and the response of Node (the project has no types of Node) */
interface Request {
    headers: Record<string, string | string[] | undefined>;
    url?: string;
    method?: string;
    setEncoding(encoding: 'utf8'): void;
    on(event: 'data', listener: (chunk: string) => void): void;
    on(event: 'end' | 'close', listener: () => void): void;
    on(event: 'error', listener: (error: unknown) => void): void;
}

interface Response {
    writeHead(status: number, headers: Record<string, string>): void;
    write(chunk: string): void;
    end(chunk: string): void;
}

/** Every request must carry it: a page of another site cannot send it without a CORS preflight the bridge ignores */
const HEADER = 'x-snookr-claude';

/** The longest wait for events of one request (s) */
const MAX_WAIT = 300;

/**
 * The bridge for a player outside of the page (Claude), in the dev server only: HTTP under /__claude, passed to the
 * page of the game through the WebSocket of the dev server (src/claude/bridge.ts answers there).
 *
 * - GET  /__claude/state[?player=N]           the state of the game
 * - POST /__claude/cmd  {cmd, args, player}   a command of the player (see SnookrPlayerApi)
 * - GET  /__claude/events?since=N&wait=S      the events after N, waiting up to S seconds for the next one
 * - GET  /__claude/stream[?since=N]           the events as they come, one JSON per line
 *
 * Only the page that opened last gets the commands (the others are told they are not used).
 */
export function claudeBridge(): Plugin {
    return {
        name: 'snookr-claude-bridge',
        apply: 'serve',
        configureServer(server) {
            const core = new ClaudeBridgeCore();
            let page: NormalizedHotChannelClient | null = null;

            server.hot.on('snookr:hello', (_data: unknown, client: NormalizedHotChannelClient) => {
                if (page && page !== client) {
                    page.send('snookr:inactive');
                }
                page = client;
            });
            server.hot.on('snookr:reply', ({ id, result }: { id: number; result: unknown }) => core.reply(id, result));
            server.hot.on('snookr:event', (event: Record<string, unknown>) => core.event(event));

            const send = (command: BridgeCommand): boolean => {
                if (!page) {
                    return false;
                }
                page.send('snookr:cmd', command as unknown as Record<string, unknown>);
                return true;
            };

            server.middlewares.use('/__claude', (req: Connect.IncomingMessage, res: unknown) => {
                void handle(req as unknown as Request, res as Response, core, send);
            });
        },
    };
}

async function handle(req: Request, res: Response, core: ClaudeBridgeCore, send: (command: BridgeCommand) => boolean): Promise<void> {
    if (req.headers[HEADER] !== '1') {
        answer(res, { status: 403, body: { ok: false, error: `the header ${HEADER}: 1 is required` } });
        return;
    }
    const url = new URL(req.url ?? '/', 'http://localhost');
    const player = url.searchParams.has('player') ? Number(url.searchParams.get('player')) : undefined;
    const since = Number(url.searchParams.get('since') ?? 0);

    if (req.method === 'GET' && url.pathname === '/state') {
        answer(res, await core.request(send, 'getState', undefined, player));
    } else if (req.method === 'POST' && url.pathname === '/cmd') {
        let command: { cmd?: unknown; args?: unknown; player?: unknown };
        try {
            command = JSON.parse(await readBody(req) || '{}');
        } catch {
            answer(res, { status: 400, body: { ok: false, error: 'the body is not JSON' } });
            return;
        }
        if (typeof command.cmd !== 'string') {
            answer(res, { status: 400, body: { ok: false, error: 'the body needs cmd (the name of the command)' } });
            return;
        }
        answer(res, await core.request(send, command.cmd, command.args, typeof command.player === 'number' ? command.player : undefined));
    } else if (req.method === 'GET' && url.pathname === '/events') {
        const wait = Math.min(MAX_WAIT, Math.max(0, Number(url.searchParams.get('wait') ?? 0))) * 1000;
        const events = await core.waitForEvents(since, wait);
        answer(res, { status: 200, body: { ok: true, events, last: core.lastSeq() } });
    } else if (req.method === 'GET' && url.pathname === '/stream') {
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-cache' });
        core.eventsSince(since).forEach(event => res.write(`${JSON.stringify(event)}\n`));
        const stop = core.subscribe(event => res.write(`${JSON.stringify(event)}\n`));
        req.on('close', stop);
    } else {
        answer(res, { status: 404, body: { ok: false, error: 'GET /state, POST /cmd, GET /events, GET /stream' } });
    }
}

function answer(res: Response, { status, body }: BridgeAnswer): void {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
}

function readBody(req: Request): Promise<string> {
    return new Promise((resolve, reject) => {
        let body = '';
        req.setEncoding('utf8');
        req.on('data', (chunk: string) => body += chunk);
        req.on('end', () => resolve(body));
        req.on('error', reject);
    });
}
