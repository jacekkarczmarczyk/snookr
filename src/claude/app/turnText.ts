import type { OfferedPot, Offers } from '../../../scripts/claudeOffers.mjs';
import type { ApiBall, ApiEventWithSeq, ApiState, XY } from '../../api/types';

/*
 * What a player of Claude is told of its turn (SNKR-182): short, all it needs for the shot, so that it asks for nothing.
 * The balls by their numbers in pool, by colour and id in snooker.
 */

export type ShotCompleted = Extract<ApiEventWithSeq, { type: 'shotCompleted' }>;

/** So many straight pots, other routes and balls to leave by a pocket are offered */
const MAX_POTS = 6;
const MAX_ROUTES = 4;
const MAX_HANGERS = 2;

const at = ({ x, y }: XY): string => `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`;

export function nameOf(ball: ApiBall | undefined): string {
    return !ball ? '?' : ball.type === 'white' ? 'cue ball' : ball.number !== null ? String(ball.number) : `${ball.type}#${ball.id}`;
}

/** The ways to play the option takes, in the order of their numbers (from 1) */
export function optionsOf(offers: Offers | null): OfferedPot[] {
    return offers ? [...offers.pots.slice(0, MAX_POTS), ...offers.routes.slice(0, MAX_ROUTES), ...(offers.hangers ?? []).slice(0, MAX_HANGERS)] : [];
}

/** The table that stays the same for the whole match: told once */
export function describeTable({ game, table }: ApiState): string {
    if (!game || !table) {
        return '';
    }
    const pockets = table.pockets.map(({ id, along, across, x, y }) => `${id} ${along}-${across} (${at({ x, y })})`).join('; ');
    const bounds = table.pool
        ? `cloth x ${table.pool.x0}..${table.pool.x1}, y ${table.pool.y0}..${table.pool.y1}; head string y ${table.pool.headStringY}, the cue ball in the kitchen has a larger y`
        : `outer size x 0..${table.width}, y 0..${table.length}${table.d ? `; the D: centre ${at(table.d.center)}, radius ${table.d.radius}` : ''}`;
    const rails = table.rails ? `\nRails: ${Object.entries(table.rails).map(([id, [from, to]]) => `${id} (${at(from)} to ${at(to)})`).join('; ')}` : '';
    return `GAME ${game.name}${game.rules ? `, rules ${game.rules}` : ''}\nTABLE ${bounds}\nPockets: ${pockets}${rails}`;
}

/** What came of a shot, for the player it is told to */
export function describeShot(shot: ShotCompleted, state: ApiState, player: number): string {
    const potted = shot.potted.map(id => nameOf(state.balls[id]));
    return [
        shot.player === player ? 'your shot' : 'the other player',
        `potted ${potted.join(', ') || 'nothing'}`,
        shot.firstTouched === null ? 'hit no ball' : `first hit ${nameOf(state.balls[shot.firstTouched])}`,
        ...(shot.points.some(Boolean) ? [`points ${shot.points.join('-')}`] : []),
        ...(shot.foul ? ['FOUL'] : []),
        ...(shot.message ? [`rules: ${shot.message.kind}`] : []),
        ...(shot.winner === null ? [] : [shot.winner === player ? 'YOU WIN THE FRAME' : 'you lose the frame']),
    ].join(', ');
}

function describeOption(pot: OfferedPot, number: number, best: boolean): string {
    if (pot.kind === 'hanger') {
        return `${number}. no pot: the ${pot.gone} of the opponent goes into ${pot.pocketName} (pocket ${pot.pocket}) and your ${pot.number} stays in front of it, your turn ends, aim ${pot.aim.x},${pot.aim.y} power ${pot.power}${pot.spin ? ` spin forward ${pot.spin.forward}` : ''}, chance ${pot.chance}`;
    }
    const way = pot.kind ? `${pot.kind}${pot.via === undefined ? '' : ` off the ${pot.via}`}${pot.rails?.length ? ` rails ${pot.rails.join(',')}` : ''}` : `cut ${Math.round(pot.cut ?? 0)}°`;
    return [
        `${number}. ${pot.name ?? pot.number ?? `ball #${pot.ball}`} to ${pot.pocketName} (pocket ${pot.pocket}), ${way}`,
        ...(pot.place ? [`cue ball placed at ${at(pot.place)}`] : []),
        `aim ${pot.aim.x},${pot.aim.y} power ${pot.power}${pot.spin ? ` spin forward ${pot.spin.forward}` : ''}`,
        ...(pot.next === undefined ? [] : [`leaves the cue ball for the ${pot.next}`]),
        ...(pot.chance === undefined ? [] : [`chance ${pot.chance}`]),
        ...(pot.wins ? ['WINS THE FRAME'] : []),
        ...(pot.onSafety ? ['played on a safety: it leaves you no next ball and the opponent snookered (safety false: a called pot, you stay at the table)'] : []),
        ...(best ? ['<- recommended'] : []),
    ].join(', ');
}

function describeCall({ turn, table }: ApiState): string {
    const { callOptions, callRequired, pushOutAllowed } = turn;
    const push = `${callRequired ? ' Nothing is played without it.' : ''}${pushOutAllowed ? ' You may declare push_out.' : ''}`;
    if (!callOptions) {
        return push.trim();
    }
    if (callOptions.pocketChoice) {
        return `DECLARE your pocket: one of ${callOptions.pocketChoice.map(id => `${id} ${table!.pockets[id].along}-${table!.pockets[id].across}`).join(', ')}.${push}`;
    }
    return `DECLARE the ball${callOptions.pocket ? ' and the pocket' : ''}${callOptions.rails ? ' and the rails' : ''}${callOptions.safety ? ', or a safety' : ''} (play does it for you).${push}`;
}

/**
 * The turn of the player, or the question it answers
 *
 * @param simulations how many shots it may still simulate, null: the level says nothing
 */
export function describeTurn(state: ApiState, player: number, offers: Offers | null, lastShot: ShotCompleted | null, level: { planDepth: number | null; simulations: number | null }): string {
    const { turn, players, question, clocks, notes } = state;
    const before = lastShot ? [`Before: ${describeShot(lastShot, state, player)}.`] : [];
    const frames = `Score ${players[player].score}-${players[1 - player].score}, frames ${players[player].frames}-${players[1 - player].frames} (you first), first to ${state.raceTo}.`;
    if (turn.phase === 'question' && question) {
        return [
            ...before, frames, describeBalls(state),
            `QUESTION: ${question.title}. ${question.description}`,
            ...question.options.map((option, index) => `${index}: ${option}`),
            'Answer with choose.',
        ].join('\n');
    }
    const options = optionsOf(offers);
    const best = offers?.choice ? options.findIndex(({ ball, pocket, kind }) => ball === offers.choice!.ball && pocket === offers.choice!.pocket && kind === offers.choice!.kind) : -1;
    const opening = notes[player].some(note => note.kind === 'break');
    return [
        ...before,
        `YOUR TURN${turn.phase === 'inHand' ? `, the cue ball is in hand (${turn.inHandZone})` : ''}. ${frames}`,
        describeBalls(state),
        ...(notes[player].length ? [`Notes: ${notes[player].map(({ kind, ...rest }) => [kind, ...Object.values(rest)].join(' ')).join('; ')}`] : []),
        describeCall(state),
        ...(clocks.shot ? [`Shot clock: ${Math.ceil(clocks.shot.remaining)} s.`] : []),
        ...(opening ? ['THE OPENING BREAK: shoot full into the first ball of the rack, power 90-100, no side spin; place the cue ball in the zone first.'] : []),
        ...(!opening && options.length ? ['Options for play:', ...options.map((pot, index) => describeOption(pot, index + 1, index === best))] : []),
        ...(!opening && offers && best < 0 ? ['No likely pot: a safety is better.'] : []),
        ...(!opening && offers?.hit ? [`0. a legal hit of the ${offers.hit.name ?? offers.hit.number ?? `#${offers.hit.ball}`}${offers.hit.cushions ? ` off ${offers.hit.cushions} cushion(s)` : ''}, no pot: aim ${offers.hit.aim.x},${offers.hit.aim.y} power ${offers.hit.power}`] : []),
        ...(offers?.last ? ['The last ball and a likely pot: play it at once.'] : []),
        ...(level.simulations ? [`You may simulate ${level.simulations} shots before this shot.`] : []),
        ...(level.planDepth ? [`Plan ${level.planDepth} ball(s) ahead.`] : []),
    ].filter(Boolean).join('\n');
}

function describeBalls({ balls, turn }: ApiState): string {
    const on = balls.filter(ball => !ball.potted);
    const cue = on.find(ball => ball.type === 'white');
    return [
        cue && turn.phase !== 'inHand' ? `Cue ball ${at(cue)}.` : '',
        `Balls: ${on.filter(ball => ball !== cue).map(ball => `${nameOf(ball)} (${at(ball)})`).join(' ')}.`,
        `May be hit first: ${on.filter(ball => ball.legalFirst).map(nameOf).join(' ') || 'none'}.`,
    ].filter(Boolean).join(' ');
}
