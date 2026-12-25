import type { BreakOrder } from './gameState';
import { getPoolVariant } from '../table/poolGames';

/*
 * What the commentator is told once about the match (SNKR-213): the rules of the game played, those only, and how the
 * match is set up on the welcome screen.
 */

/** The match as far as it is known; a record does not say the order of the breaks nor the clock */
export interface MatchSetup {
    game: string;
    rules: string;
    table: string;
    reds: number;
    raceTo: number;
    breaks?: BreakOrder;
    clock?: boolean;
}

const NAMES: Record<string, string> = {
    'regular': 'snooker', 'arcade': 'snooker, the arcade game', 'funky': 'snooker, the funky game', 'black': 'the black ball game of snooker', 'shootout': 'Snooker Shoot Out',
    '8ball': '8-ball', 'heyball': 'heyball', '9ball': '9-ball', '10ball': '10-ball', 'onepocket': 'one pocket', 'bank': 'bank pool', 'straight': 'straight pool (14.1)',
};

/** The games with a file of rules of their own for a variant */
const VARIANT_RULES: Record<string, string> = { '8ball.wepf': '8ball-wepf', '8ball.english': '8ball-english', '8ball.blackball': '8ball-blackball' };

/** The file of rules (rules/*.md of the skill of the commentator) of the game; the snooker games without one of their own are played as snooker */
export function rulesOf(game: string, rules: string): string {
    return game === 'shootout' ? game : getPoolVariant(game, rules) ? VARIANT_RULES[`${game}.${rules}`] ?? game : 'snooker';
}

/** What the players chose of the rules, in words */
function choicesOf({ game, rules, reds }: MatchSetup): string[] {
    const variant = getPoolVariant(game, rules);
    if (variant?.nineBall) {
        const { breakBox, threeBalls, oneOnSpot } = variant.nineBall;
        return [
            `the break from ${breakBox ? 'the break box only (the middle of the kitchen)' : 'the whole kitchen, no break box'}`,
            `the three-ball rule on the break: ${threeBalls ? 'yes' : 'no'}`,
            `the ${oneOnSpot ? '1' : '9'} on the foot spot`,
        ];
    }
    switch (`${game}.${variant?.id ?? ''}`) {
        case '8ball.wpa':
            return ['WPA rules'];
        case '8ball.wepf':
            return ['international rules (WEPF)'];
        case '8ball.english':
            return ['old English rules: two visits after a foul, red and yellow balls'];
        case '8ball.blackball':
            return ['WPA Blackball: one free shot after a foul, red and yellow balls'];
        case 'heyball.easybreak':
            return ['the easier break: no crossings of the head string needed'];
        case 'heyball.ihpa':
            return ['IHPA rules: four crossings of the head string on the break'];
        case '10ball.wpa':
            return ['no early ten: the 10 wins only as the last ball'];
        case '10ball.early':
            return ['early ten: the 10 called and potted wins at any time'];
        case 'bank.short':
            return ['nine balls, to five banks'];
        case 'bank.full':
            return ['fifteen balls, to eight banks'];
        case 'regular.':
            return [`${reds} reds${reds === 6 ? ' (Six Reds Snooker)' : ''}`];
        default:
            return [];
    }
}

const TABLES: Record<string, string> = { '9': '9 ft', '7': '7 ft (American)', '7e': '7 ft (English)', '9h': '9 ft (heyball)', '9p': '9 ft with pool balls', '12': '12 ft' };

/** The match for the commentator: the file of its rules and a line of the game, the choices of its rules, the table, the clock, the frames and who breaks */
export function describeMatch(match: MatchSetup): { rules: string; setup: string } {
    const { game, rules, table, raceTo, breaks, clock } = match;
    const shotClock = getPoolVariant(game, rules)?.shotClock;
    return {
        rules: rulesOf(game, rules),
        setup: [
            NAMES[game] ?? game,
            ...choicesOf(match),
            ...(TABLES[table] ? [`table ${TABLES[table]}`] : []),
            ...(shotClock && clock !== undefined ? [clock ? `shot clock ${shotClock.seconds} s, one extension of ${shotClock.extension} s a frame` : 'no shot clock'] : []),
            raceTo === 1 ? 'a match of one frame' : `the first to win ${raceTo} frames`,
            ...(breaks && raceTo > 1 ? [breaks === 'winner' ? 'the winner of a frame breaks the next one' : 'the players break in turn'] : []),
        ].join(' | '),
    };
}
