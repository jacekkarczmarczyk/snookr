import type { Connect, NormalizedHotChannelClient, Plugin } from 'vite';
import { ClaudeBridgeCore } from './claudeBridgeCore';
import type { BridgeAnswer, BridgeCommand, BridgeCoreOptions } from './claudeBridgeCore';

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

/** The longest wait for events of one request (s) */
const MAX_WAIT = 300;

export interface ClaudeBridgeOptions extends BridgeCoreOptions {
    /**
     * The name of the app: the channels of the WebSocket (`${name}:cmd` …, the page side: src/bridge/connectBridge.ts
     * with the same name), the header every request carries (`x-${name}-claude: 1`) and the name of the plugin
     */
    name: string;
    /** Where the bridge answers in the dev server */
    path?: string;
    /** How long the page may take to answer a command (ms) */
    timeout?: number;
    /** How many events are kept for the clients that ask for the ones they missed */
    bufferSize?: number;
}

/**
 * The bridge between Claude outside of the page and the page of the app, in the dev server only (SNKR-63: it knows
 * no app): HTTP under the path, passed to the page through the WebSocket of the dev server.
 *
 * - GET  {path}/state[?player=N]           the state of the app (the command getState of the page)
 * - POST {path}/cmd  {cmd, args, player}   a command for the page
 * - GET  {path}/events?since=N&wait=S      the events after N, waiting up to S seconds for the next one
 * - GET  {path}/stream[?since=N]           the events as they come, one JSON per line
 *
 * With `client=C` the requests that wait for the events (/stream, /events with wait) say who waits (e.g. a player):
 * the page is told the clients connected (`${name}:clients`, SNKR-102).
 *
 * Every request carries the header `x-${name}-claude: 1`: a page of another site cannot send it without a CORS
 * preflight the bridge ignores. Only the page that opened last gets the commands (the others are told they are not
 * used).
 */
export function claudeBridge({ name, path = '/__claude', timeout, bufferSize, ...coreOptions }: ClaudeBridgeOptions): Plugin {
    const header = `x-${name}-claude`;
    return {
        name: `${name}-claude-bridge`,
        apply: 'serve',
        configureServer(server) {
            const core = new ClaudeBridgeCore(timeout, bufferSize, coreOptions);
            let page: NormalizedHotChannelClient | null = null;

            server.hot.on(`${name}:hello`, (_data: unknown, client: NormalizedHotChannelClient) => {
                if (page && page !== client) {
                    page.send(`${name}:inactive`);
                }
                page = client;
                client.send(`${name}:clients`, { clients: core.connectedClients() });
            });
            // who waits for the events now (SNKR-102): the page shows whether Claude is connected
            core.onClients(clients => page?.send(`${name}:clients`, { clients }));
            server.hot.on(`${name}:reply`, ({ id, result }: { id: number; result: unknown }) => core.reply(id, result));
            server.hot.on(`${name}:event`, (event: Record<string, unknown>) => core.event(event));

            const send = (command: BridgeCommand): boolean => {
                if (!page) {
                    return false;
                }
                page.send(`${name}:cmd`, command as unknown as Record<string, unknown>);
                return true;
            };

            server.middlewares.use(path, (req: Connect.IncomingMessage, res: unknown) => {
                void handle(req as unknown as Request, res as Response, core, send, header);
            });
        },
    };
}

async function handle(req: Request, res: Response, core: ClaudeBridgeCore, send: (command: BridgeCommand) => boolean, header: string): Promise<void> {
    if (req.headers[header] !== '1') {
        answer(res, { status: 403, body: { ok: false, error: `the header ${header}: 1 is required` } });
        return;
    }
    const url = new URL(req.url ?? '/', 'http://localhost');
    const player = url.searchParams.has('player') ? Number(url.searchParams.get('player')) : undefined;
    const since = Number(url.searchParams.get('since') ?? 0);
    /** Who waits for the events (?client=1: the player 1, ?client=commentator), SNKR-102 */
    const client = url.searchParams.get('client');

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
        const release = client && wait > 0 ? core.connect(client) : null;
        const events = await core.waitForEvents(since, wait);
        release?.();
        answer(res, { status: 200, body: { ok: true, events, last: core.lastSeq() } });
    } else if (req.method === 'GET' && url.pathname === '/stream') {
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-cache' });
        core.eventsSince(since).forEach(event => res.write(`${JSON.stringify(event)}\n`));
        const stop = core.subscribe(event => res.write(`${JSON.stringify(event)}\n`));
        const release = client ? core.connect(client) : null;
        req.on('close', () => {
            stop();
            release?.();
        });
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
