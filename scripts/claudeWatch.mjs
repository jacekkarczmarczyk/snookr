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
            return false;
        case 'shotCompleted':
            // the shot of the other player comes with the turn (watchFilter)
            return event.player === player;
        default:
            return true;
    }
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
