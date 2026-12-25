// Which events wake the player outside of the page (Claude), for scripts/claude.mjs watch and wait-turn.

/** The event matters to the player: a turn or a question for them, the end of a frame or of the match */
export function concerns(event, player) {
    if (player === undefined) {
        return true;
    }
    switch (event.type) {
        case 'turn':
            return event.player === player;
        case 'question':
            return event.question.decider === null || event.question.decider === player;
        case 'said':
            // neither what the player says itself nor the words of the commentator (player null)
            return event.message.player !== null && event.message.player !== player;
        case 'shotStarted':
        case 'matchStarted':
        case 'matchLeft':
            return false;
        case 'shotCompleted':
            // the shot of the other player comes with the turn (watchFilter)
            return event.player === player;
        default:
            return true;
    }
}

/** The event with the numbers of the pool balls next to their ids (SNKR-137: an id said as the number of a ball) */
export function withNumbers(event, balls) {
    const shot = event.type === 'shotCompleted' ? event : event.lastShot;
    if (!shot || !balls?.some(ball => typeof ball.number === 'number')) {
        return event;
    }
    const number = id => (id === null ? null : balls[id]?.number ?? 'cue');
    const numbered = { ...shot, pottedNumbers: shot.potted.map(number), firstNumber: number(shot.firstTouched) };
    return event.type === 'shotCompleted' ? numbered : { ...event, lastShot: numbered };
}

/** Whether something waits for the player now (the turn or a question of the rules), from the state of the game */
export function isTurnOf(state, player) {
    const phase = state?.turn?.phase;
    return phase === 'question'
        ? state.question?.decider === player
        : (phase === 'aiming' || phase === 'inHand') && state.turn.player === player;
}

/** The turn or the question that waits for the player, as the event `watch` would have given; null: none */
export function waitingEvent(state, player) {
    if (!isTurnOf(state, player)) {
        return null;
    }
    return state.turn.phase === 'question'
        ? { type: 'question', question: state.question, now: true }
        : { type: 'turn', player, phase: state.turn.phase, level: state.players[player]?.level ?? null, now: true };
}

/** About how many characters the voices say in a second, as in src/commentary/commentatorVoice.ts */
const CHARACTERS_A_SECOND = 14;
/** How long the commentator may take to answer a line before the silence counts (ms) */
const ANSWER_TIME = 8000;
/** Saving tokens, the commentator is woken so many times in a row only because nobody speaks: then it waits for something to happen */
const QUIET_LINES = 3;

/**
 * When the commentator should be woken because nobody speaks (SNKR-157: it speaks most of the time). The end of its words
 * is reckoned from their length; the pause after them is mostly short (the words need a moment: they are asked for a
 * little before the end), now and then longer. Every line costs: saving, only a few of them when nothing happens (SNKR-125).
 *
 * @param random 0 … 1
 * @param isSaving whether tokens are saved now
 */
export function silenceWatch(now, random = Math.random, isSaving = () => true) {
    let end = now;
    let due = now + ANSWER_TIME;
    let quietLines = 0;
    const pause = () => (random() < 0.25 ? 5000 + 5000 * random() : -2000 + 3500 * random());
    return {
        /** The commentator said it */
        said(text, at) {
            end = Math.max(end, at) + text.length / CHARACTERS_A_SECOND * 1000;
            due = end + pause();
        },
        /** A line was given: the commentator answers it (quiet: given only because nobody spoke) */
        told(at, quiet = false) {
            quietLines = quiet ? quietLines + 1 : 0;
            due = Math.max(end, at + ANSWER_TIME) + pause();
        },
        isDue: at => at >= due && (quietLines < QUIET_LINES || !isSaving()),
    };
}

/** The shot is over and the game waits for somebody (or the match ended): the events after a shot say so */
export function isSettled(events) {
    const shot = events.findIndex(event => event.type === 'shotCompleted');
    return shot >= 0 && events.slice(shot + 1).some(event => event.type === 'turn' || event.type === 'matchOver'
        || event.type === 'question' && event.question.decider !== null);
}

/**
 * The events as `watch` gives them to the player (SNKR-125: every line wakes the model with its whole context): only
 * those that concern them; the last shot of the other player comes in the turn or the question after it, as `lastShot`.
 */
export function watchFilter(player) {
    let lastShot = null;
    return (event) => {
        if (player !== undefined && event.type === 'shotCompleted') {
            lastShot = event.player === player ? null : event;
        }
        if (!concerns(event, player)) {
            return null;
        }
        if (lastShot && (event.type === 'turn' || event.type === 'question')) {
            const shot = { ...lastShot };
            delete shot.type;
            lastShot = null;
            return { ...event, lastShot: shot };
        }
        return event;
    };
}
