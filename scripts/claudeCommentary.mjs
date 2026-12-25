// The lines the commentator gets (SNKR-83, SNKR-158), from the state of the game and its events: for scripts/claude.mjs
// commentate and for the desktop app (src/commentary). The plan of Claude is not told: the commentator sees what anybody
// watching does.

/** The notes of the board (BoardNote of src/rules/messages.ts) in words; those the line tells anyway: none */
const NOTES = {
    freeBall: () => 'has a FREE BALL',
    touchingBall: () => 'the cue ball touches a ball',
    frameBall: () => 'on the FRAME BALL',
    snookersRequired: ({ count }) => `NEEDS ${count} SNOOKER${count > 1 ? 'S' : ''}`,
    deciderPots: ({ pots, attempts }) => `the blue ball decider: ${pots} potted of ${attempts}`,
    break: () => 'the opening break',
    group: ({ group }) => `plays the ${group === 'low' ? 'low' : 'high'} balls`,
    onTheEight: () => 'on the 8',
    openTable: () => 'the table is open',
    visits: ({ count }) => `has ${count} visits`,
    freeShot: () => 'a free shot: any ball first',
    pushOutAllowed: () => 'may push out',
    twoFoulsInRow: () => 'has two fouls in a row, the third one loses the rack',
    ballsOwed: ({ count }) => `owes ${count} ball${count > 1 ? 's' : ''}`,
    pocket: ({ side }) => `scores in ${side === 'left' ? 'lb' : 'lt'}`,
};

/** What the board says of the players, the one at the table first (SNKR-213) */
function boardNotes({ players, notes, turn }) {
    return [turn.player, 1 - turn.player].flatMap(player => {
        const words = (notes?.[player] ?? []).map(note => NOTES[note.kind]?.(note)).filter(Boolean);
        return words.length ? [`${players[player].name}: ${words.join(', ')}`] : [];
    });
}

const ZONES = { D: 'in the D', anywhere: 'anywhere', kitchen: 'behind the head string', breakBox: 'in the break box', breakEnds: 'on the head string near a side cushion', baulk: 'in baulk' };

/** The table in a line: whose turn, the balls, the frames, what Claude may play (`table`: the describe of the page) */
export function situation(state, table) {
    const next = state.players[state.turn.player];
    const zone = state.turn.phase === 'inHand' ? ZONES[state.turn.inHandZone] : undefined;
    return [
        `next ${next.name}${next.level ? ` (${next.level})` : ' (human: no hints, no drawing)'} ${state.turn.phase}${zone ? ` ${zone}` : ''}`,
        ...boardNotes(state),
        table.balls,
        `score ${state.players.map(each => each.score).join('-')}, frames ${state.players.map(each => each.frames).join('-')} of ${state.raceTo}`,
        ...(next.level && table.options.length ? [`CAN PLAY ${table.options.join(' | ')}`] : []),
    ].filter(Boolean);
}

/** The name of a ball as in the tags of the commentator (ballName of src/commentary/commentaryDrawing.ts) */
const nameOf = ball => (!ball ? 'none' : ball.type === 'white' ? 'the cue ball' : String(ball.number ?? (ball.type === 'red' ? `r${ball.id}` : ball.type)));

/** What came of the shot, in words; course: how the balls went (shotCourse of src/shots/shotCourse.ts) */
export function shotWords(event, state, called, moved, course = []) {
    const potted = event.potted.map(id => state.balls[id]);
    const pocket = called?.pocket === undefined ? null : state.table.pockets[called.pocket];
    const inOff = potted.some(ball => ball?.type === 'white');
    const over = event.winner === null && state.turn.player !== event.player && !['question', 'waiting'].includes(state.turn.phase);
    return [
        called?.safety ? 'called a safety' : called?.pushOut ? 'called a push out' : called?.ball === undefined ? '' : `called ${nameOf(state.balls[called.ball])}${pocket ? `>${pocket.along[0]}${pocket.across[0]}` : ''}`,
        `potted ${potted.map(nameOf).join(', ') || 'nothing'}`,
        event.firstTouched === null ? 'hit no ball' : `first hit ${nameOf(state.balls[event.firstTouched])}`,
        ...course,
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
        ...shotWords(event, state, called, movedBalls(places, table.places), table.course),
        ...(event.winner === null ? situation(state, table) : []),
    ].join(' | ');
}

/** Who commentates: the files of the skill to read (SNKR-173) */
export function commentatorsLine({ styles, draws }) {
    return [
        `you are: ${styles.map((style, index) => `${styles.length > 1 ? `${index + 1}: ` : ''}styles/${style}.md`).join(' and ')}${styles.length > 1 ? ' (two of you: read two.md)' : ''}`,
        ...(draws ? [] : ['no drawing']),
    ].join(' | ');
}

/** The end of a frame or of the match */
export function overLine(event, players) {
    return `${event.type}: ${players?.[event.winner]?.name ?? `player ${event.winner}`} wins${event.frames ? `, frames ${event.frames.join('-')}` : ''}`;
}
