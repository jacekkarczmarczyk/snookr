import type { PoolBallSkin } from '../drawing';
import type { Ball, BallOn, BoardNote, ChoiceOption, CueBallZone, Foul, FrameState, PoolGroup, RulesMessage, ShotChoice } from '../rules';
import { texts } from './i18n';
import type { RulesWords } from './rules';

/**
 * The texts of the rules: what the rules tell the players (fouls, messages, choices, notes), worded for the game in
 * the current language (the words are in pl.ts and en.ts).
 */

export interface RulesTextContext {
    names: readonly [string, string];
    /** The look of the pool balls: the groups of 8-ball are named after it */
    skin: PoolBallSkin;
}

function words(): RulesWords {
    return texts().rules;
}

function capitalize(text: string): string {
    return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * The ball by its colour, a pool object ball by its number.
 */
export function ballName(ball: Ball): string {
    const type = ball.getBallType();
    const ballNumber = ball.getBallNumber();
    if (type !== 'white' && ballNumber) {
        return String(ballNumber);
    }
    const { balls } = words();
    return type in balls ? balls[type as keyof typeof balls] : type;
}

/**
 * E.g. "czerwona", "kolor", "free ball (żółta)", "3".
 */
export function describeBallOn(ballOn: BallOn): string {
    const { balls, anyColor, freeBall } = words();
    switch (ballOn.kind) {
        case 'red':
            return balls.red;
        case 'color':
            return balls[ballOn.color];
        case 'anyColor':
            return anyColor;
        case 'freeBall':
            return freeBall(balls[ballOn.color]);
        case 'number':
            return String(ballOn.number);
    }
}

/**
 * Where the cue ball in hand may be placed, e.g. "bila w ręku w D".
 */
export function describeZone(zone: CueBallZone): string {
    return words().zones[zone];
}

export function groupName(group: PoolGroup, context: RulesTextContext): string {
    return words().groups[context.skin][group];
}

/**
 * The foul in lower case, e.g. "biała wpadła do łuzy".
 */
export function describeFoul(foul: Foul): string {
    const { fouls } = words();
    switch (foul.kind) {
        case 'noBallHit':
            return fouls.noBallHit;
        case 'wrongBallFirst':
            return fouls.wrongBallFirst(ballName(foul.hit), foul.ballOn ? describeBallOn(foul.ballOn) : null);
        case 'cueBallPotted':
            return foul.onBreak ? fouls.cueBallPottedOnBreak : fouls.cueBallPotted;
        case 'pushedTouching':
            return fouls.pushedTouching(ballName(foul.ball));
        case 'snookeredBehindNominated':
            return foul.freeBall ? fouls.freeBallSnookered(ballName(foul.ball)) : fouls.nominatedSnookered(ballName(foul.ball));
        case 'wrongPot':
            return fouls.wrongPot(foul.balls.map(ballName).join(', '));
        case 'opponentBallPotted':
            return fouls.opponentBallPotted;
        case 'noRailAfterContact':
            return fouls.noRailAfterContact;
        case 'noCushion':
            return fouls.noCushion;
        case 'breakRails':
            return fouls.breakRails(foul.reached, foul.required);
        case 'breakCrossings':
            return fouls.breakCrossings(foul.reached, foul.required);
        case 'time':
            return fouls.time;
    }
}

/**
 * The fouls of the shot in one sentence, e.g. "Biała nie trafiła żadnej bili, biała wpadła do łuzy".
 */
export function describeFouls(fouls: readonly Foul[]): string {
    return capitalize(fouls.map(describeFoul).join(', ') || words().fouls.foul);
}

/**
 * The choice as an option of the dialog, e.g. "Ola gra: czerwona, bila w ręku w D".
 */
export function describeChoice(option: ChoiceOption, context: RulesTextContext): string {
    const { names } = context;
    const rules = words();
    switch (option.kind) {
        case 'turn': {
            const extras = [
                option.visits && option.visits > 1 ? rules.visits(option.visits) : null,
                option.eightSpotted ? rules.eightSpotted : null,
                option.inHand ? describeZone(option.inHand) : null,
            ].filter((extra): extra is string => extra !== null);
            const miss = option.miss ? `Miss ${option.miss.count}/${option.miss.max}: ` : '';
            const ballOn = option.ballOn ? `: ${describeBallOn(option.ballOn)}` : '';
            return `${miss}${names[option.player]} ${rules.turns[option.how]}${ballOn}${extras.map(extra => `, ${extra}`).join('')}`;
        }
        case 'rerack':
            return rules.rerack(names[option.breaker]);
        case 'restore':
            return `Miss ${option.miss.count}/${option.miss.max}: ${rules.restore(names[option.player])}`;
        case 'group':
            return groupName(option.group, context);
    }
}

/**
 * The options of the dialog: "Graj" for one choice, otherwise each choice.
 */
export function describeChoices(choices: readonly ShotChoice<FrameState>[], context: RulesTextContext): string[] {
    const { play } = words();
    if (choices.length === 1) {
        return [play];
    }
    return choices.map(choice => choice.option ? describeChoice(choice.option, context) : play);
}

/**
 * The title and the description of the dialog with the message (lines of the description separated with \n).
 *
 * @param choices the choices that follow the message (one choice: the description says how the play goes on)
 */
export function describeMessage(message: RulesMessage, choices: readonly ShotChoice<FrameState>[], context: RulesTextContext): { title: string; description: string } {
    const { names } = context;
    const { messages: m, zones } = words();
    const decides = (player: number): string => ` · ${m.decides(names[player])}`;
    switch (message.kind) {
        case 'snookerFoul': {
            const offender = names[message.offender];
            const incoming = 1 - message.offender;
            return {
                title: `${m.foul(offender)}${message.decides ? decides(incoming) : ''}`,
                description: `${describeFouls(message.fouls)}.\n${m.penalty(names[incoming], message.penalty)}`
                    + (message.inHandAnywhere ? `, ${zones.anywhere}` : '')
                    + (message.missWarning ? `\n${m.missWarning(names[incoming])}` : ''),
            };
        }
        case 'timeUp':
            return {
                title: `${m.timeUp} · ${message.scores[0]}:${message.scores[1]}`,
                description: m.frameWonBy(names[message.winner]),
            };
        case 'blueDecider': {
            const { score } = message;
            return {
                title: `${message.after === 'timeUp' ? m.timeUp : m.tieAfterLastBlack} · ${score}:${score} · ${m.blueDecider}`,
                description: `${m.blueDeciderRules}\n${m.drawStarts(names[message.starter])}`,
            };
        }
        case 'deciderAttempt':
            return {
                title: `${m.deciderAttempt(names[message.player], message.potted)} · ${message.pots[0]}:${message.pots[1]}`,
                description: message.winner !== null ? m.frameWonBy(names[message.winner]) : m.nextAttempt(names[message.next]),
            };
        case 'respottedBlack':
            return {
                title: m.respottedBlackTitle(message.score),
                description: m.respottedBlack(names[message.starter]),
            };
        case 'poolFoul': {
            const offender = names[message.offender];
            const title = `${m.foul(describeFouls([message.foul]))}${message.decides !== null ? decides(message.decides) : ''}`;
            if ((message.foulsInRow ?? 0) >= 3) {
                // WPA 7.11: the third foul in a row of 14.1
                return { title, description: m.thirdFoulInRow(offender, message.pointsLost ?? 0) };
            }
            const next = choices.length === 1 ? choices[0].option : undefined;
            const parts = [
                message.pointsLost ? `${offender} −${message.pointsLost}` : null,
                next ? describeChoice(next, context) : null,
                message.foulsInRow === 2 ? m.twoFoulsInRow(offender) : null,
            ].filter((part): part is string => part !== null);
            return { title, description: parts.join('. ') };
        }
        case 'illegalBreak': {
            const { unit, reached, required } = message.shortfall;
            return {
                title: `${m.illegalBreak}${decides(message.decides)}`,
                description: { rails: m.railsShortfall, headString: m.headStringShortfall, points: m.pointsShortfall, crossings: m.crossingsShortfall, softBreak: m.softBreakShortfall }[unit](reached, required),
            };
        }
        case 'breakFoulRerack': {
            const { reached, required } = message.shortfall;
            return {
                title: m.breakFoul,
                description: m.breakFoulRerack(reached, required, names[message.breaker]),
            };
        }
        case 'straightBreakFoul':
            return {
                title: `${m.breakFoul}: −${message.pointsLost}${decides(message.decides)}`,
                description: m.straightBreakRule,
            };
        case 'eightOnBreak':
            return message.withCueBall
                ? { title: `${m.eightAndCueBallOnBreak}${decides(message.decides)}`, description: `${m.breakFoul}.` }
                : { title: `${m.eightOnBreak}${decides(message.decides)}`, description: '' };
        case 'eightOnBreakRerack':
            return { title: m.eightOnBreak, description: m.breaksAgain(names[message.breaker]) };
        case 'chooseGroup':
            return { title: `${m.bothGroupsPotted} · ${m.chooses(names[message.player])}`, description: m.chooseYourGroup };
        case 'pushOut':
            return { title: `${m.pushOut}${decides(message.decides)}`, description: '' };
        case 'uncalledPot':
            return { title: `${m.uncalledPot}${decides(message.decides)}`, description: '' };
    }
}

/**
 * The note under the panel of a player: the text and the highlighted value after it.
 */
export function describeNote(note: BoardNote, context: RulesTextContext): { text: string; value?: string | number } {
    const { notes, pocketSides } = words();
    switch (note.kind) {
        case 'group':
            return { text: groupName(note.group, context) };
        case 'snookersRequired':
        case 'visits':
        case 'ballsOwed':
            return { text: notes[note.kind], value: note.count };
        case 'deciderPots':
            return { text: notes.deciderPots, value: `${note.pots}/${note.attempts}` };
        case 'ballOn':
            return { text: notes.ballOn, value: note.number };
        case 'pocket':
            return { text: notes.pocket, value: pocketSides[note.side] };
        case 'raceTo':
            return { text: notes.raceTo, value: note.points };
        default:
            return { text: notes[note.kind] };
    }
}
