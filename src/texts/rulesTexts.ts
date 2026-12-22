import type { PoolBallSkin } from '../classes/snookrBallPainter';
import type { Ball, BallColor, BallOn, BoardNote, ChoiceOption, CueBallZone, Foul, FrameState, PoolGroup, RulesMessage, ShotChoice } from '../rules';

/**
 * The texts of the rules: what the rules tell the players (fouls, messages, choices, notes), worded for the game.
 */

export interface RulesTextContext {
    names: readonly [string, string];
    /** The look of the pool balls: the groups of 8-ball are named after it */
    skin: PoolBallSkin;
}

const BALL_NAMES: Record<'white' | BallColor, string> = {
    white: 'biała',
    red: 'czerwona',
    yellow: 'żółta',
    green: 'zielona',
    brown: 'brązowa',
    blue: 'niebieska',
    pink: 'różowa',
    black: 'czarna',
};

const ZONES: Record<CueBallZone, string> = {
    D: 'bila w ręku w D',
    anywhere: 'bila w ręku na całym stole',
    kitchen: 'bila w ręku za linią główną',
    baulk: 'bila w ręku w baulk',
};

const GROUPS: Record<PoolBallSkin, Record<PoolGroup, string>> = {
    numbered: { low: 'Pełne', high: 'Połówki' },
    redYellow: { low: 'Czerwone', high: 'Żółte' },
};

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
    return type in BALL_NAMES ? BALL_NAMES[type as keyof typeof BALL_NAMES] : type;
}

/**
 * E.g. "czerwona", "kolor", "free ball (żółta)", "3".
 */
export function describeBallOn(ballOn: BallOn): string {
    switch (ballOn.kind) {
        case 'red':
            return BALL_NAMES.red;
        case 'color':
            return BALL_NAMES[ballOn.color];
        case 'anyColor':
            return 'kolor';
        case 'freeBall':
            return `free ball (${BALL_NAMES[ballOn.color]})`;
        case 'number':
            return String(ballOn.number);
    }
}

/**
 * Where the cue ball in hand may be placed, e.g. "bila w ręku w D".
 */
export function describeZone(zone: CueBallZone): string {
    return ZONES[zone];
}

export function groupName(group: PoolGroup, context: RulesTextContext): string {
    return GROUPS[context.skin][group];
}

/**
 * The foul in lower case, e.g. "biała wpadła do łuzy".
 */
export function describeFoul(foul: Foul): string {
    switch (foul.kind) {
        case 'noBallHit':
            return 'biała nie trafiła żadnej bili';
        case 'wrongBallFirst':
            return `najpierw trafiona: ${ballName(foul.hit)}${foul.ballOn ? `, grana: ${describeBallOn(foul.ballOn)}` : ''}`;
        case 'cueBallPotted':
            return foul.onBreak ? 'biała wpadła do łuzy na rozbiciu' : 'biała wpadła do łuzy';
        case 'pushedTouching':
            return `biała poruszyła styczną bilę (${ballName(foul.ball)})`;
        case 'snookeredBehindNominated':
            return foul.freeBall
                ? `free ball (${ballName(foul.ball)}) zasnookerował przeciwnika`
                : `zgłoszona bila (${ballName(foul.ball)}) zasnookerowała przeciwnika`;
        case 'wrongPot':
            return `wbita niewłaściwa bila: ${foul.balls.map(ballName).join(', ')}`;
        case 'opponentBallPotted':
            return 'wbita bila przeciwnika';
        case 'noRailAfterContact':
            return 'po trafieniu żadna bila nie dotknęła bandy';
        case 'noCushion':
            return 'żadna bila nie doszła do bandy ani do łuzy';
        case 'breakRails':
            return `do band doszło ${foul.reached} z ${foul.required} wymaganych bil`;
        case 'time':
            return 'czas na uderzenie minął';
    }
}

/**
 * The fouls of the shot in one sentence, e.g. "Biała nie trafiła żadnej bili, biała wpadła do łuzy".
 */
export function describeFouls(fouls: readonly Foul[]): string {
    return capitalize(fouls.map(describeFoul).join(', ') || 'faul');
}

const TURNS: Record<Extract<ChoiceOption, { kind: 'turn' }>['how'], string> = {
    plays: 'gra',
    fromPosition: 'gra z tej pozycji',
    again: 'gra ponownie z tej pozycji',
    continues: 'gra dalej',
};

/**
 * The choice as an option of the dialog, e.g. "Ola gra: czerwona, bila w ręku w D".
 */
export function describeChoice(option: ChoiceOption, context: RulesTextContext): string {
    const { names } = context;
    switch (option.kind) {
        case 'turn': {
            const extras = [
                option.visits && option.visits > 1 ? (option.visits === 2 ? 'dwie wizyty' : `wizyty: ${option.visits}`) : null,
                option.eightSpotted ? 'ósemka wraca' : null,
                option.inHand ? describeZone(option.inHand) : null,
            ].filter((extra): extra is string => extra !== null);
            const miss = option.miss ? `Miss ${option.miss.count}/${option.miss.max}: ` : '';
            const ballOn = option.ballOn ? `: ${describeBallOn(option.ballOn)}` : '';
            return `${miss}${names[option.player]} ${TURNS[option.how]}${ballOn}${extras.map(extra => `, ${extra}`).join('')}`;
        }
        case 'rerack':
            return `Nowe ustawienie, rozbija ${names[option.breaker]}`;
        case 'restore':
            return `Miss ${option.miss.count}/${option.miss.max}: bile wracają, ${names[option.player]} gra ponownie`;
        case 'group':
            return groupName(option.group, context);
    }
}

/**
 * The options of the dialog: "Graj" for one choice, otherwise each choice.
 */
export function describeChoices(choices: readonly ShotChoice<FrameState>[], context: RulesTextContext): string[] {
    if (choices.length === 1) {
        return ['Graj'];
    }
    return choices.map(choice => choice.option ? describeChoice(choice.option, context) : 'Graj');
}

/**
 * The title and the description of the dialog with the message (lines of the description separated with \n).
 *
 * @param choices the choices that follow the message (one choice: the description says how the play goes on)
 */
export function describeMessage(message: RulesMessage, choices: readonly ShotChoice<FrameState>[], context: RulesTextContext): { title: string; description: string } {
    const { names } = context;
    switch (message.kind) {
        case 'snookerFoul': {
            const offender = names[message.offender];
            const incoming = names[1 - message.offender];
            return {
                title: `Faul: ${offender}${message.decides ? ` · decyduje ${incoming}` : ''}`,
                description: `${describeFouls(message.fouls)}.\n${incoming}: +${message.penalty} pkt`
                    + (message.inHandAnywhere ? `, ${describeZone('anywhere')}` : '')
                    + (message.missWarning ? `\nOstrzeżenie: przy kolejnym missie ${incoming} może zagrać białą z dowolnego miejsca.` : ''),
            };
        }
        case 'timeUp':
            return {
                title: `Koniec czasu · ${message.scores[0]}:${message.scores[1]}`,
                description: `Frejma wygrywa ${names[message.winner]}.`,
            };
        case 'blueDecider': {
            const { score } = message;
            return {
                title: `${message.after === 'timeUp' ? 'Koniec czasu' : 'Remis po ostatniej czarnej'} · ${score}:${score} · dogrywka na niebieską`,
                description: 'Niebieska na swoim miejscu, biała z D, na zmianę po jednej próbie. Wygrywa, kto przy równej liczbie prób wbije więcej razy.'
                    + `\nLosowanie: zaczyna ${names[message.starter]}.`,
            };
        }
        case 'deciderAttempt':
            return {
                title: `Dogrywka: ${names[message.player]}: ${message.potted ? 'wbita' : 'niewbita'} · ${message.pots[0]}:${message.pots[1]}`,
                description: message.winner !== null ? `Frejma wygrywa ${names[message.winner]}.` : `Próbuje ${names[message.next]}.`,
            };
        case 'respottedBlack':
            return {
                title: `Remis ${message.score}:${message.score} · gra o czarną`,
                description: `Czarna wraca na swoje miejsce. Losowanie: zaczyna ${names[message.starter]}, z bilą w ręku.\nWbicie albo faul kończy frejma.`,
            };
        case 'poolFoul': {
            const offender = names[message.offender];
            const title = `Faul: ${describeFouls([message.foul])}${message.decides !== null ? ` · decyduje ${names[message.decides]}` : ''}`;
            if ((message.foulsInRow ?? 0) >= 3) {
                // WPA 7.11: the third foul in a row of 14.1
                return { title, description: `Trzeci faul z rzędu: ${offender} −${message.pointsLost ?? 0}, nowe ustawienie, ${offender} rozbija.` };
            }
            const next = choices.length === 1 ? choices[0].option : undefined;
            const parts = [
                message.pointsLost ? `${offender} −${message.pointsLost}` : null,
                next ? describeChoice(next, context) : null,
                message.foulsInRow === 2 ? `${offender} ma dwa faule z rzędu` : null,
            ].filter((part): part is string => part !== null);
            return { title, description: parts.join('. ') };
        }
        case 'illegalBreak': {
            const { unit, reached, required } = message.shortfall;
            return {
                title: `Nieprawidłowe rozbicie · decyduje ${names[message.decides]}`,
                description: unit === 'rails'
                    ? `Bez wbitej bili do band doszło ${reached} z ${required} wymaganych bil.`
                    : `Rozbicie dało ${reached} z ${required} wymaganych punktów, bile zostaną ustawione od nowa.`,
            };
        }
        case 'breakFoulRerack': {
            const { reached, required } = message.shortfall;
            return {
                title: 'Faul na rozbiciu',
                description: `Do bandy doszło ${reached} z ${required} wymaganych bil. Nowe ustawienie, rozbija ${names[message.breaker]} i ma dwie wizyty.`,
            };
        }
        case 'straightBreakFoul':
            return {
                title: `Faul na rozbiciu: −${message.pointsLost} · decyduje ${names[message.decides]}`,
                description: 'Biała i dwie bile muszą dojść do band.',
            };
        case 'eightOnBreak':
            return message.withCueBall
                ? { title: `Ósemka i biała na rozbiciu · decyduje ${names[message.decides]}`, description: 'Faul na rozbiciu.' }
                : { title: `Ósemka na rozbiciu · decyduje ${names[message.decides]}`, description: '' };
        case 'eightOnBreakRerack':
            return { title: 'Ósemka na rozbiciu', description: `Nowe ustawienie, ponownie rozbija ${names[message.breaker]}.` };
        case 'chooseGroup':
            return { title: `Wbite bile obu grup · wybiera ${names[message.player]}`, description: 'Wybierz swoją grupę.' };
        case 'pushOut':
            return { title: `Push out · decyduje ${names[message.decides]}`, description: '' };
        case 'uncalledPot':
            return { title: `Bila wbita bez zapowiedzi · decyduje ${names[message.decides]}`, description: '' };
    }
}

/**
 * The note under the panel of a player: the text and the highlighted value after it.
 */
export function describeNote(note: BoardNote, context: RulesTextContext): { text: string; value?: string | number } {
    switch (note.kind) {
        case 'snookered':
            return { text: 'Snooker' };
        case 'freeBall':
            return { text: 'Free ball' };
        case 'touchingBall':
            return { text: 'Bila styczna' };
        case 'frameBall':
            return { text: 'Frame ball' };
        case 'snookersRequired':
            return { text: 'Potrzebne snookery:', value: note.count };
        case 'deciderPots':
            return { text: 'Niebieska:', value: `${note.pots}/${note.attempts}` };
        case 'break':
            return { text: 'Rozbicie' };
        case 'group':
            return { text: groupName(note.group, context) };
        case 'onTheEight':
            return { text: 'Na ósemkę' };
        case 'openTable':
            return { text: 'Stół otwarty' };
        case 'visits':
            return { text: 'Wizyty:', value: note.count };
        case 'freeShot':
            return { text: 'Free shot' };
        case 'ballOn':
            return { text: 'Bila na:', value: note.number };
        case 'pushOutAllowed':
            return { text: 'Można zagrać push out' };
        case 'twoFoulsInRow':
            return { text: 'Dwa faule z rzędu' };
        case 'ballsOwed':
            return { text: 'Bile do oddania:', value: note.count };
        case 'pocket':
            return { text: 'Łuza:', value: note.side === 'left' ? 'lewa' : 'prawa' };
        case 'raceTo':
            return { text: 'Gra do:', value: note.points };
    }
}
