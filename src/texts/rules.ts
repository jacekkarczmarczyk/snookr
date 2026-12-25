import type { PoolBallSkin } from '../drawing';
import type { BallColor, BoardNote, ChoiceOption, CueBallZone, PoolGroup } from '../rules';

export type TurnHow = Extract<ChoiceOption, { kind: 'turn' }>['how'];

/**
 * The words and the phrases of the messages of the rules; the names of the players and of the balls come in
 * already worded.
 */
export interface RulesWords {
    balls: Record<'white' | BallColor, string>;
    anyColor: string;
    freeBall(ball: string): string;
    zones: Record<CueBallZone, string>;
    groups: Record<PoolBallSkin, Record<PoolGroup, string>>;

    fouls: {
        /** The foul when nothing else is known */
        foul: string;
        noBallHit: string;
        wrongBallFirst(hit: string, ballOn: string | null): string;
        cueBallPotted: string;
        cueBallPottedOnBreak: string;
        pushedTouching(ball: string): string;
        freeBallSnookered(ball: string): string;
        nominatedSnookered(ball: string): string;
        wrongPot(balls: string): string;
        opponentBallPotted: string;
        noRailAfterContact: string;
        noCushion: string;
        breakRails(reached: number, required: number): string;
        breakCrossings(reached: number, required: number): string;
        time: string;
    };

    turns: Record<TurnHow, string>;
    /** More than one visit */
    visits(count: number): string;
    eightSpotted: string;
    rerack(breaker: string): string;
    restore(player: string): string;
    /** The button of the dialog with one choice */
    play: string;

    messages: {
        foul(what: string): string;
        decides(player: string): string;
        chooses(player: string): string;
        penalty(player: string, points: number): string;
        missWarning(player: string): string;
        timeUp: string;
        frameWonBy(player: string): string;
        tieAfterLastBlack: string;
        blueDecider: string;
        blueDeciderRules: string;
        drawStarts(player: string): string;
        deciderAttempt(player: string, potted: boolean): string;
        nextAttempt(player: string): string;
        respottedBlackTitle(score: number): string;
        respottedBlack(starter: string): string;
        thirdFoulInRow(player: string, points: number): string;
        twoFoulsInRow(player: string): string;
        illegalBreak: string;
        railsShortfall(reached: number, required: number): string;
        headStringShortfall(reached: number, required: number): string;
        pointsShortfall(reached: number, required: number): string;
        crossingsShortfall(reached: number, required: number): string;
        softBreakShortfall(reached: number, required: number): string;
        breakFoul: string;
        breakFoulRerack(reached: number, required: number, breaker: string): string;
        straightBreakRule: string;
        eightAndCueBallOnBreak: string;
        eightOnBreak: string;
        breaksAgain(breaker: string): string;
        bothGroupsPotted: string;
        chooseYourGroup: string;
        pushOut: string;
        uncalledPot: string;
    };

    /** The notes under the panels (the group is named after the balls) */
    notes: Record<Exclude<BoardNote['kind'], 'group'>, string>;
    pocketSides: Record<'left' | 'right', string>;
}

export const pl: RulesWords = {
    balls: {
        white: 'biała',
        red: 'czerwona',
        yellow: 'żółta',
        green: 'zielona',
        brown: 'brązowa',
        blue: 'niebieska',
        pink: 'różowa',
        black: 'czarna',
    },
    anyColor: 'kolor',
    freeBall: ball => `free ball (${ball})`,
    zones: {
        D: 'bila w ręku w D',
        anywhere: 'bila w ręku na całym stole',
        kitchen: 'bila w ręku za linią główną',
        breakBox: 'bila w ręku w break boxie',
        breakEnds: 'bila w ręku na linii głównej, do 16 cm od bocznej bandy',
        baulk: 'bila w ręku w baulk',
    },
    groups: {
        numbered: { low: 'Pełne', high: 'Połówki' },
        redYellow: { low: 'Czerwone', high: 'Żółte' },
    },

    fouls: {
        foul: 'faul',
        noBallHit: 'biała nie trafiła żadnej bili',
        wrongBallFirst: (hit, ballOn) => `najpierw trafiona: ${hit}${ballOn ? `, grana: ${ballOn}` : ''}`,
        cueBallPotted: 'biała wpadła do łuzy',
        cueBallPottedOnBreak: 'biała wpadła do łuzy na rozbiciu',
        pushedTouching: ball => `biała poruszyła styczną bilę (${ball})`,
        freeBallSnookered: ball => `free ball (${ball}) zasnookerował przeciwnika`,
        nominatedSnookered: ball => `zgłoszona bila (${ball}) zasnookerowała przeciwnika`,
        wrongPot: balls => `wbita niewłaściwa bila: ${balls}`,
        opponentBallPotted: 'wbita bila przeciwnika',
        noRailAfterContact: 'po trafieniu żadna bila nie dotknęła bandy',
        noCushion: 'żadna bila nie doszła do bandy ani do łuzy',
        breakRails: (reached, required) => `do band doszło ${reached} z ${required} wymaganych bil`,
        breakCrossings: (reached, required) => `środek stołu przeszło ${reached} z ${required} wymaganych bil`,
        time: 'czas na uderzenie minął',
    },

    turns: {
        plays: 'gra',
        fromPosition: 'gra z tej pozycji',
        again: 'gra ponownie z tej pozycji',
        continues: 'gra dalej',
    },
    visits: count => count === 2 ? 'dwie wizyty' : `wizyty: ${count}`,
    eightSpotted: 'ósemka wraca',
    rerack: breaker => `Nowe ustawienie, rozbija ${breaker}`,
    restore: player => `bile wracają, ${player} gra ponownie`,
    play: 'Graj',

    messages: {
        foul: what => `Faul: ${what}`,
        decides: player => `decyduje ${player}`,
        chooses: player => `wybiera ${player}`,
        penalty: (player, points) => `${player}: +${points} pkt`,
        missWarning: player => `Ostrzeżenie: przy kolejnym missie ${player} może zagrać białą z dowolnego miejsca.`,
        timeUp: 'Koniec czasu',
        frameWonBy: player => `Frejma wygrywa ${player}.`,
        tieAfterLastBlack: 'Remis po ostatniej czarnej',
        blueDecider: 'dogrywka na niebieską',
        blueDeciderRules: 'Niebieska na swoim miejscu, biała z D, na zmianę po jednej próbie. Wygrywa, kto przy równej liczbie prób wbije więcej razy.',
        drawStarts: player => `Losowanie: zaczyna ${player}.`,
        deciderAttempt: (player, potted) => `Dogrywka: ${player}: ${potted ? 'wbita' : 'niewbita'}`,
        nextAttempt: player => `Próbuje ${player}.`,
        respottedBlackTitle: score => `Remis ${score}:${score} · gra o czarną`,
        respottedBlack: starter => `Czarna wraca na swoje miejsce. Losowanie: zaczyna ${starter}, z bilą w ręku.\nWbicie albo faul kończy frejma.`,
        thirdFoulInRow: (player, points) => `Trzeci faul z rzędu: ${player} −${points}, nowe ustawienie, ${player} rozbija.`,
        twoFoulsInRow: player => `${player} ma dwa faule z rzędu`,
        illegalBreak: 'Nieprawidłowe rozbicie',
        railsShortfall: (reached, required) => `Bez wbitej bili do band doszło ${reached} z ${required} wymaganych bil.`,
        headStringShortfall: (reached, required) => `Wbitych albo za linią główną: ${reached} z ${required} wymaganych bil.`,
        pointsShortfall: (reached, required) => `Rozbicie dało ${reached} z ${required} wymaganych punktów, bile zostaną ustawione od nowa.`,
        crossingsShortfall: (reached, required) => `Przejścia bil przez linię główną i wbicia: ${reached} z ${required} wymaganych. Trzecie takie rozbicie przegrywa frejma.`,
        softBreakShortfall: (reached, required) => `Do band albo łuz doszło ${reached} z ${required} wymaganych bil.`,
        breakFoul: 'Faul na rozbiciu',
        breakFoulRerack: (reached, required, breaker) => `Do bandy doszło ${reached} z ${required} wymaganych bil. Nowe ustawienie, rozbija ${breaker} i ma dwie wizyty.`,
        straightBreakRule: 'Biała i dwie bile muszą dojść do band.',
        eightAndCueBallOnBreak: 'Ósemka i biała na rozbiciu',
        eightOnBreak: 'Ósemka na rozbiciu',
        breaksAgain: breaker => `Nowe ustawienie, ponownie rozbija ${breaker}.`,
        bothGroupsPotted: 'Wbite bile obu grup',
        chooseYourGroup: 'Wybierz swoją grupę.',
        pushOut: 'Push out',
        uncalledPot: 'Bila wbita bez zapowiedzi',
    },

    notes: {
        snookered: 'Snooker',
        freeBall: 'Free ball',
        touchingBall: 'Bila styczna',
        frameBall: 'Frame ball',
        snookersRequired: 'Potrzebne snookery:',
        deciderPots: 'Niebieska:',
        break: 'Rozbicie',
        onTheEight: 'Na ósemkę',
        openTable: 'Stół otwarty',
        visits: 'Wizyty:',
        freeShot: 'Free shot',
        ballOn: 'Bila na:',
        pushOutAllowed: 'Można zagrać push out',
        twoFoulsInRow: 'Dwa faule z rzędu',
        ballsOwed: 'Bile do oddania:',
        pocket: 'Łuza:',
        raceTo: 'Gra do:',
    },
    pocketSides: { left: 'lewa', right: 'prawa' },
};

export const en: RulesWords = {
    balls: {
        white: 'white',
        red: 'red',
        yellow: 'yellow',
        green: 'green',
        brown: 'brown',
        blue: 'blue',
        pink: 'pink',
        black: 'black',
    },
    anyColor: 'colour',
    freeBall: ball => `free ball (${ball})`,
    zones: {
        D: 'cue ball in hand in the D',
        anywhere: 'cue ball in hand anywhere',
        kitchen: 'cue ball in hand behind the head string',
        breakBox: 'cue ball in hand in the break box',
        breakEnds: 'cue ball in hand on the head string, within 16 cm of a side cushion',
        baulk: 'cue ball in hand in baulk',
    },
    groups: {
        numbered: { low: 'Solids', high: 'Stripes' },
        redYellow: { low: 'Reds', high: 'Yellows' },
    },

    fouls: {
        foul: 'foul',
        noBallHit: 'the cue ball hit no ball',
        wrongBallFirst: (hit, ballOn) => `hit first: ${hit}${ballOn ? `, ball on: ${ballOn}` : ''}`,
        cueBallPotted: 'the cue ball went into a pocket',
        cueBallPottedOnBreak: 'the cue ball went into a pocket on the break',
        pushedTouching: ball => `the cue ball moved the touching ball (${ball})`,
        freeBallSnookered: ball => `the free ball (${ball}) snookered the opponent`,
        nominatedSnookered: ball => `the nominated ball (${ball}) snookered the opponent`,
        wrongPot: balls => `ball not on potted: ${balls}`,
        opponentBallPotted: 'a ball of the opponent potted',
        noRailAfterContact: 'no ball reached a rail after the contact',
        noCushion: 'no ball reached a cushion or a pocket',
        breakRails: (reached, required) => `${reached} of the ${required} required balls reached the rails`,
        breakCrossings: (reached, required) => `${reached} of the ${required} required balls crossed the centre line`,
        time: 'the shot clock ran out',
    },

    turns: {
        plays: 'plays',
        fromPosition: 'plays from this position',
        again: 'plays again from this position',
        continues: 'plays on',
    },
    visits: count => count === 2 ? 'two visits' : `visits: ${count}`,
    eightSpotted: 'the 8 is spotted',
    rerack: breaker => `New rack, ${breaker} breaks`,
    restore: player => `the balls go back, ${player} plays again`,
    play: 'Play',

    messages: {
        foul: what => `Foul: ${what}`,
        decides: player => `${player} decides`,
        chooses: player => `${player} chooses`,
        penalty: (player, points) => `${player}: +${points} points`,
        missWarning: player => `Warning: after another miss ${player} may play the cue ball from anywhere.`,
        timeUp: 'Time up',
        frameWonBy: player => `${player} wins the frame.`,
        tieAfterLastBlack: 'Tie after the last black',
        blueDecider: 'blue ball decider',
        blueDeciderRules: 'The blue on its spot, the cue ball from the D, one attempt each in turn. After an equal number of attempts, whoever potted more wins.',
        drawStarts: player => `Draw: ${player} starts.`,
        deciderAttempt: (player, potted) => `Decider: ${player}: ${potted ? 'potted' : 'missed'}`,
        nextAttempt: player => `Next attempt: ${player}.`,
        respottedBlackTitle: score => `Tie ${score}:${score} · re-spotted black`,
        respottedBlack: starter => `The black goes back on its spot. Draw: ${starter} starts, with the cue ball in hand.\nA pot or a foul ends the frame.`,
        thirdFoulInRow: (player, points) => `Third foul in a row: ${player} −${points}, new rack, ${player} breaks.`,
        twoFoulsInRow: player => `${player} has two fouls in a row`,
        illegalBreak: 'Illegal break',
        railsShortfall: (reached, required) => `No ball potted and ${reached} of the ${required} required balls reached the rails.`,
        headStringShortfall: (reached, required) => `Balls potted or over the head string: ${reached} of the ${required} required.`,
        pointsShortfall: (reached, required) => `The break scored ${reached} of the ${required} required points, the balls will be racked again.`,
        crossingsShortfall: (reached, required) => `Balls over the head string and pots: ${reached} of the ${required} required. The third such break loses the rack.`,
        softBreakShortfall: (reached, required) => `${reached} of the ${required} required balls reached the rails or the pockets.`,
        breakFoul: 'Foul on the break',
        breakFoulRerack: (reached, required, breaker) => `${reached} of the ${required} required balls reached a cushion. New rack, ${breaker} breaks and has two visits.`,
        straightBreakRule: 'The cue ball and two object balls must reach the rails.',
        eightAndCueBallOnBreak: 'The 8 and the cue ball potted on the break',
        eightOnBreak: 'The 8 potted on the break',
        breaksAgain: breaker => `New rack, ${breaker} breaks again.`,
        bothGroupsPotted: 'Balls of both groups potted',
        chooseYourGroup: 'Choose your group.',
        pushOut: 'Push out',
        uncalledPot: 'Ball potted without a call',
    },

    notes: {
        snookered: 'Snookered',
        freeBall: 'Free ball',
        touchingBall: 'Touching ball',
        frameBall: 'Frame ball',
        snookersRequired: 'Snookers required:',
        deciderPots: 'Blue:',
        break: 'Break-off',
        onTheEight: 'On the 8',
        openTable: 'Open table',
        visits: 'Visits:',
        freeShot: 'Free shot',
        ballOn: 'Ball on:',
        pushOutAllowed: 'Push out allowed',
        twoFoulsInRow: 'Two fouls in a row',
        ballsOwed: 'Balls owed:',
        pocket: 'Pocket:',
        raceTo: 'Race to:',
    },
    pocketSides: { left: 'left', right: 'right' },
};
