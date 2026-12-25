// The lines the commentator gets (SNKR-83, SNKR-158), from the state of the game and its events: for scripts/claude.mjs
// commentate and for the desktop app (src/commentary). The plan of Claude is not told: the commentator sees what anybody
// watching does.

/** The table in a line: whose turn, the balls, the frames, what Claude may play (`table`: the describe of the page) */
export function situation(state, table) {
    const next = state.players[state.turn.player];
    return [
        `next ${next.name}${next.level ? ` (${next.level})` : ' (human: no hints, no drawing)'} ${state.turn.phase}`,
        table.balls,
        `score ${state.players.map(each => each.score).join('-')}, frames ${state.players.map(each => each.frames).join('-')} of ${state.raceTo}`,
        ...(next.level && table.options.length ? [`CAN PLAY ${table.options.join(' | ')}`] : []),
    ].filter(Boolean);
}

/** The name of a ball as in the tags of the commentator (ballName of src/commentary/commentaryDrawing.ts) */
const nameOf = ball => (!ball ? 'none' : ball.type === 'white' ? 'the cue ball' : String(ball.number ?? (ball.type === 'red' ? `r${ball.id}` : ball.type)));

/** What came of the shot, in words */
export function shotWords(event, state, called, moved) {
    const potted = event.potted.map(id => state.balls[id]);
    const pocket = called?.pocket === undefined ? null : state.table.pockets[called.pocket];
    const inOff = potted.some(ball => ball?.type === 'white');
    const over = event.winner === null && state.turn.player !== event.player && !['question', 'waiting'].includes(state.turn.phase);
    return [
        called?.safety ? 'called a safety' : called?.pushOut ? 'called a push out' : called?.ball === undefined ? '' : `called ${nameOf(state.balls[called.ball])}${pocket ? `>${pocket.along[0]}${pocket.across[0]}` : ''}`,
        `potted ${potted.map(nameOf).join(', ') || 'nothing'}`,
        event.firstTouched === null ? 'hit no ball' : `first hit ${nameOf(state.balls[event.firstTouched])}`,
        event.points.some(Boolean) ? `points ${event.points.join('-')}` : '',
        event.foul ? `FOUL ${inOff ? 'the cue ball in' : event.message?.foul?.kind ?? event.message?.kind ?? ''}` : '',
        event.winner === null ? '' : `FRAME WON by ${state.players[event.winner].name}`,
        over ? `the visit is over: ${event.foul ? 'a foul' : called?.safety ? `a safety${potted.length ? ' (the ball potted stays down, the turn passes all the same)' : ''}` : potted.length ? 'by the rules, though a ball went in' : 'nothing potted'}` : '',
        moved ? `moved ${moved}` : '',
    ].filter(Boolean);
}

/** The object balls that are elsewhere than before the shot; most of them (the break, a new rack): not told */
function movedBalls(before, after) {
    const moved = Object.entries(after).filter(([name, place]) => {
        if (!before[name] || name === '0' || name === 'white') {
            return false;
        }
        const [[x, y], [u, v]] = [before[name], place].map(each => each.split(',').map(Number));
        return Math.hypot(x - u, y - v) > 1.5;
    });
    return moved.length > 6 ? '' : moved.map(([name, place]) => `${name} from ${before[name]} to ${place}`).join(', ');
}

/** The table now, in a line that begins with the word */
export function tableLine(word, state, table) {
    return [word, ...situation(state, table)].join(' | ');
}

/**
 * A shot in a line: what was called, what went in, the first ball hit, a foul, why the visit is over, the balls moved,
 * whose turn it is, the balls, and what Claude may play.
 *
 * @param called the call of the shot (turn.call when it was played)
 * @param places where the balls were before it (the places of describe)
 */
export function shotLine(event, state, table, called, places) {
    const shooter = state.players[event.player];
    return [
        `#${event.seq} ${shooter.name}${shooter.level ? ` (${shooter.level})` : ''}`,
        ...shotWords(event, state, called, movedBalls(places, table.places)),
        ...(event.winner === null ? situation(state, table) : []),
    ].join(' | ');
}

/** The end of a frame or of the match */
export function overLine(event, players) {
    return `${event.type}: ${players?.[event.winner]?.name ?? `player ${event.winner}`} wins${event.frames ? `, frames ${event.frames.join('-')}` : ''}`;
}
