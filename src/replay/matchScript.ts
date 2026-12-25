import { shotWords, situation } from '../../scripts/claudeCommentary.mjs';
import type { RecordEntry } from '../match/gameRecord';
import { isFoulMessage } from '../match/matchStats';
import type { Game } from '../table/Game';
import type { RulesMessage } from '../rules';
import { ballName } from '../commentary/commentaryDrawing';
import { shotCourse } from '../shots/shotCourse';
import { playShot } from '../shots/simulateShot';
import { serializeTable } from '../shots/thoughtWays';
import { describeBalls, describeOptions, placesOf } from '../commentary/tableFacts';
import { claudePlayer } from '../players/traits';
import type { ApiBall, ApiClaudePlayer, ApiState } from '../api/types';

/** A shot of a record as its commentator is told it (SNKR-185) */
export interface ScriptShot {
    n: number;
    /** The table before it, with what could be played */
    before: string;
    /** What came of it, with the times of its moments */
    after: string;
    /** In a few words, for the course of the whole match */
    short: string;
    /** When a ball drops, by its name (s after the strike) */
    pots: { name: string; t: number }[];
}

/** The hints are for the audience of a replay, for a human player too: as for a good one */
const HUMAN_HINTS = 'pro';

function errorsOf(state: ApiState, player: number): ApiClaudePlayer['errors'] {
    const { aimSigma: aim, aimPerPower, eyeSigma: eye, powerSigma: power, spinSigma: spin, bridge, blunderRate: blunder } = claudePlayer(state.players[player].level ?? HUMAN_HINTS);
    return { aim, aimPerPower, eye, power, spin, bridge, blunder };
}

/** A ball rolled again ends where the record has it, up to so much (table units) */
const SAME_PLACE = 3;

/**
 * The moments of the shot: the first ball hit moves, a ball drops, all rest (s after the strike); how the balls went, when
 * the shot rolled again ends as in the record (it does not keep the tuning of the physics it was played with)
 */
function rolled(game: Game, { shot: fired, result }: RecordEntry, next: RecordEntry | undefined, balls: readonly ApiBall[], cue: number, stepsPerSecond: number): { contact: number | null; pots: Map<number, number>; rest: number; course: string[] } {
    const shot = fired!;
    const seconds = (steps: number): number => Math.round(steps / stepsPerSecond * 10) / 10;
    const pots = new Map<number, number>();
    let contact: number | null = null;
    const { x, y } = shot.cueBall;
    const { steps, copies, shotData } = playShot(game, {
        cueBallAt: shot.cueBall,
        aimAt: { x: x + shot.speed.x, y: y + shot.speed.y },
        power: Math.hypot(shot.speed.x, shot.speed.y) / game.getPhysics().getSetting('maxShotPower') * 100,
        spin: { forward: shot.forward, side: shot.side },
    }, (flat, now) => {
        flat.x.forEach((_, ball) => {
            if (contact === null && ball !== cue && (flat.vx[ball] !== 0 || flat.vy[ball] !== 0)) {
                contact = seconds(now);
            }
            if (flat.potted[ball] && !pots.has(ball)) {
                // those potted before the shot are down at its first step
                pots.set(ball, now === 0 ? -1 : seconds(now));
            }
        });
        return true;
    });
    const later = result?.winner === null ? next?.before.balls : undefined;
    const asRecorded = !!result && copies.every((copy, id) => {
        const down = (pots.get(id) ?? -1) >= 0;
        const place = copy.getPosition();
        return down === result.potted.includes(id)
            && (id === cue || copy.isPotted() || !later || Math.hypot(place.getX() - later[id].x, place.getY() - later[id].y) < SAME_PLACE);
    });
    const course = !asRecorded ? [] : shotCourse({
        events: shotData.getLog().getEvents(),
        idOf: ball => copies.indexOf(ball),
        balls: balls.map((ball, id) => ({ ...ball, x: copies[id].getPosition().getX(), y: copies[id].getPosition().getY() })),
        names: balls.map(ballName),
        table: serializeTable(game),
        call: shot.call,
    });
    return { contact, pots, rest: seconds(steps), course };
}

/**
 * The shot of the record in the words for the commentator.
 *
 * @param game with the balls as before the shot
 * @param now the state of the game before the shot
 * @param next the next shot of the record: whose turn it is after this one
 */
export function scriptShot(game: Game, now: ApiState, entry: RecordEntry, next: RecordEntry | undefined, stepsPerSecond: number): ScriptShot {
    const { n, before, shot, result } = entry;
    const fired = shot!;
    const cue = now.balls.findIndex(({ type }) => type === 'white');
    const state: ApiState = {
        ...now,
        // the cue ball in hand stands already where the player put it
        balls: now.balls.map((ball, id) => id === cue ? { ...ball, ...fired.cueBall, potted: false } : ball),
        turn: { ...now.turn, player: fired.player, phase: 'aiming', call: fired.call },
        players: now.players.map((player, index) => {
            const seat = before.seats[index];
            return { ...player, name: before.names[index], score: before.score[index], frames: before.frames[index], level: seat.kind === 'claude' ? seat.level : null };
        }),
        raceTo: before.raceTo,
    };
    const hinted: ApiState = {
        ...state,
        players: state.players.map((player, index) => ({ ...player, level: player.level ?? HUMAN_HINTS, claude: { errors: errorsOf(state, index) } as ApiClaudePlayer })),
    };
    const table = { balls: describeBalls(state), options: describeOptions(hinted), places: placesOf(state) };

    const potted = result?.potted ?? [];
    const kind = result?.message ?? null;
    const message = kind === null ? null : { kind } as RulesMessage;
    const foul = isFoulMessage(message) || kind === 'eightOnBreak' && potted.includes(cue);
    const event = { player: fired.player, potted, firstTouched: result?.firstTouched ?? null, points: result?.points ?? [0, 0], foul, message, winner: result?.winner ?? null };
    // the first shot of the next frame says nothing of the end of this visit
    const after: ApiState = { ...state, turn: { ...state.turn, player: next?.shot?.player ?? fired.player } };
    const { contact, pots, rest, course } = rolled(game, entry, next, state.balls, cue, stepsPerSecond);
    const words = shotWords(event as never, after, fired.call, '', course);

    const drops = potted.map(id => ({ name: ballName(state.balls[id]), t: Math.max(0, pots.get(id) ?? rest) }));
    const times = [
        contact === null ? '' : `contact ${contact} s`,
        ...drops.map(({ name, t }) => `${name} in at ${t} s`),
        `at rest ${rest} s`,
    ].filter(Boolean).join(', ');
    const who = state.players[fired.player].name;
    const names = drops.map(({ name }) => name).join(', ');
    return {
        n,
        before: [...(before.inHand ? ['cue ball was in hand'] : []), ...situation(state, { ...table, options: [] }).map(part => part.replace(' (human: no hints, no drawing)', '')), ...(table.options.length ? [`CAN PLAY ${table.options.join(' | ')}`] : [])].join(' | '),
        after: [who, ...words, `TIMES ${times}`].join(' | '),
        short: `${who}: ${foul ? 'FOUL' : names ? `potted ${names}` : fired.call?.safety ? 'safety' : 'nothing potted'}${event.winner === null ? '' : ` — FRAME WON by ${state.players[event.winner].name}`}`,
        pots: drops,
    };
}
