import type { RulesMessage } from './messages';

/**
 * The player who answers the message of the rules: the one who chooses how the play goes on. Null when the message
 * is only read (one way to go on): either player may close it.
 */
export function messageDecider(message: RulesMessage): number | null {
    switch (message.kind) {
        case 'snookerFoul':
            return message.decides ? 1 - message.offender : null;
        case 'poolFoul':
        case 'illegalBreak':
        case 'straightBreakFoul':
        case 'eightOnBreak':
        case 'pushOut':
        case 'uncalledPot':
            return message.decides;
        case 'chooseGroup':
            return message.player;
        case 'timeUp':
        case 'blueDecider':
        case 'deciderAttempt':
        case 'respottedBlack':
        case 'breakFoulRerack':
        case 'eightOnBreakRerack':
            return null;
    }
}
