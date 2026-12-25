/** The match: the board, the menus of the sound and of the settings, the questions, the results. */
export interface MatchTexts {
    /** The break of the player at the table */
    breakScore: string;
    shotTime: string;
    extension: string;
    pushOut: string;
    safety: string;
    pocketChosen: string;
    choosePocket: string;
    choosePocketHint: string;
    called(ball: string): string;
    calledRails(count: number): string;
    calledPocket: string;
    changeCall: string;
    callShot: string;
    nominateBall: string;
    callHintRails: string;
    callHintPocket: string;
    callHintBall: string;
    /** The button of the declaration when nothing is played before it (SNKR-155) */
    callFirst(ask: string): string;
    /** The menu of the sound: the game on or off, the murmur, the crowd and the commentator each with its volume */
    sound: { title: string; all: string; murmur: string; crowd: string; commentator: string };
    /** Who commentates (SNKR-173) */
    commentators: {
        title: string;
        /** Between the two names */
        and: string;
        howMany: string;
        one: string;
        two: string;
        first: string;
        second: string;
        languages: Record<'pl' | 'en', string>;
        voice: string;
        /** The voice that suits the commentator, when none is chosen; its name */
        suited: (name: string) => string;
        draws: string;
    };
    /** The settings of the game: how Claude shows what it thinks about, its plan on the table (SNKR-164), what is seen while a commentator draws (SNKR-158) */
    settings: { title: string; thinking: string; thinkingLooks: Record<'ghosts' | 'lines' | 'streaks' | 'direction' | 'off', string>; plan: string; aiming: string; aimingHeld: string; mustCall: string; commentary: string; commentaryViews: Record<'both' | 'commentator' | 'thinking', string> };
    concedeFrame: string;
    wins(player: string): string;
    undoTitle: string;
    undoDescription: string;
    undo: string;
    leaveTitle: string;
    leaveDescription: string;
    concedeTitle(player: string): string;
    concedeDescription(opponent: string): string;
    /** Under a question Claude answers */
    waitingFor(player: string): string;
    /** The end of a frame (SNKR-90): the title, who breaks the next one */
    frameWon(player: string, frame: number): string;
    breaksNext(player: string): string;
    /** The same match once more, on the result of the match (SNKR-97) */
    playAgain: string;
    /** The statistics of a frame and of the match (SNKR-91) */
    stats: {
        title: string;
        points: string;
        highestBreak: string;
        bestRun: string;
        balls: string;
        potSuccess: string;
        visits: string;
        fouls: string;
        shots: string;
        duration(time: string): string;
    };
}

export const pl: MatchTexts = {
    breakScore: 'Break',
    shotTime: 'Czas',
    extension: 'Przedłużenie: raz na frejma',
    pushOut: 'Push out',
    safety: 'Safety',
    pocketChosen: 'Łuza wybrana',
    choosePocket: 'Wybierz łuzę',
    choosePocketHint: 'Kliknij jedną z dwóch łuz po stronie rozstawienia bil; bez wyboru: łuza po drugiej stronie niż biała',
    called: ball => `Zapowiedź: ${ball}`,
    calledRails: count => ` · bandy: ${count}`,
    calledPocket: ' · łuza',
    changeCall: ' · zmień',
    callShot: 'Zapowiedz',
    nominateBall: 'Nominuj bilę',
    callHintRails: 'Kliknij bilę, bandy po kolei, potem łuzę',
    callHintPocket: 'Kliknij bilę, potem łuzę',
    callHintBall: 'Kliknij bilę',
    callFirst: ask => `Najpierw ${ask.toLowerCase()}`,
    sound: { title: 'Dźwięk', all: 'Dźwięk gry', murmur: 'Szum sali', crowd: 'Publiczność (oklaski, jęki)', commentator: 'Komentator' },
    commentators: {
        title: 'Komentatorzy', and: ' i ', howMany: 'Przy mikrofonie', one: 'Jedna osoba', two: 'Dwie osoby, rozmawiają', first: 'Pierwszy głos', second: 'Drugi głos',
        languages: { pl: 'Po polsku', en: 'Po angielsku' }, voice: 'Lektor', suited: name => `Dobrany (${name})`, draws: 'Pierwszy głos rysuje po stole',
    },
    settings: {
        title: 'Ustawienia',
        thinking: 'Myślenie Claude’a',
        thinkingLooks: { ghosts: 'Jadące duchy', lines: 'Linie', streaks: 'Smugi', direction: 'Linia i kierunek bili', off: 'Tylko duch białej' },
        plan: 'Plan Claude’a na stole',
        aiming: 'Twoje celowanie',
        aimingHeld: 'Tylko gdy trzymam przycisk myszy',
        mustCall: 'Bez zapowiedzi nie ma uderzenia (bila i łuza, w snookerze kolor)',
        commentary: 'Na stole podczas komentarza',
        commentaryViews: { both: 'Rysunek komentatora na zmianę z Claude’em', commentator: 'Tylko rysunek komentatora', thinking: 'Tylko myślenie i plan Claude’a' },
    },
    concedeFrame: 'Poddaj frejma',
    wins: player => `${player} wygrywa`,
    undoTitle: 'Cofnąć uderzenie?',
    undoDescription: 'Bile i wynik wrócą do stanu sprzed ostatniego uderzenia.',
    undo: 'Cofnij',
    leaveTitle: 'Przerwać mecz?',
    leaveDescription: 'Mecz się skończy bez wyniku, wrócicie do menu.',
    concedeTitle: player => `${player} poddaje frejma?`,
    concedeDescription: opponent => `Frejma wygrywa ${opponent}, bez względu na wynik.`,
    waitingFor: player => `Czeka na decyzję: ${player}`,
    frameWon: (player, frame) => `Frejm ${frame} dla: ${player}`,
    breaksNext: player => `Następnego frejma rozbija ${player}`,
    playAgain: 'Rewanż',
    stats: {
        title: 'Statystyki meczu',
        points: 'Punkty',
        highestBreak: 'Najwyższy brejk',
        bestRun: 'Najdłuższa seria',
        balls: 'Wbite bile',
        potSuccess: 'Skuteczność',
        visits: 'Podejścia',
        fouls: 'Faule',
        shots: 'Uderzenia',
        duration: time => `Czas: ${time}`,
    },
};

export const en: MatchTexts = {
    breakScore: 'Break',
    shotTime: 'Time',
    extension: 'Extension: once a frame',
    pushOut: 'Push out',
    safety: 'Safety',
    pocketChosen: 'Pocket chosen',
    choosePocket: 'Choose pocket',
    choosePocketHint: 'Click one of the two pockets at the foot of the table; without a choice: the pocket on the other side from the cue ball',
    called: ball => `Called: ${ball}`,
    calledRails: count => ` · rails: ${count}`,
    calledPocket: ' · pocket',
    changeCall: ' · change',
    callShot: 'Call shot',
    nominateBall: 'Nominate ball',
    callHintRails: 'Click the ball, the rails in order, then the pocket',
    callHintPocket: 'Click the ball, then the pocket',
    callHintBall: 'Click the ball',
    callFirst: ask => `${ask} first`,
    sound: { title: 'Sound', all: 'Game sound', murmur: 'Murmur of the hall', crowd: 'Crowd (applause, groans)', commentator: 'Commentator' },
    commentators: {
        title: 'Commentators', and: ' and ', howMany: 'At the microphone', one: 'One person', two: 'Two, in conversation', first: 'First', second: 'Second',
        languages: { pl: 'In Polish', en: 'In English' }, voice: 'Voice', suited: name => `The one that suits (${name})`, draws: 'The first one draws on the table',
    },
    settings: {
        title: 'Settings',
        thinking: 'Claude’s thinking',
        thinkingLooks: { ghosts: 'Rolling ghosts', lines: 'Lines', streaks: 'Streaks', direction: 'Line and direction', off: 'Only the ghost ball' },
        plan: 'Claude’s plan on the table',
        aiming: 'Your aiming',
        aimingHeld: 'Only while I hold the mouse button',
        mustCall: 'No shot without a call (the ball and the pocket, the colour in snooker)',
        commentary: 'On the table during the commentary',
        commentaryViews: { both: 'The commentator’s drawing in turns with Claude', commentator: 'Only the commentator’s drawing', thinking: 'Only Claude’s thinking and plan' },
    },
    concedeFrame: 'Concede frame',
    wins: player => `${player} wins`,
    undoTitle: 'Undo the shot?',
    undoDescription: 'The balls and the score go back to how they were before the last shot.',
    undo: 'Undo',
    leaveTitle: 'Abandon the match?',
    leaveDescription: 'The match ends without a result and you go back to the menu.',
    concedeTitle: player => `${player} concedes the frame?`,
    concedeDescription: opponent => `${opponent} wins the frame, whatever the score.`,
    waitingFor: player => `Waiting for ${player} to decide`,
    frameWon: (player, frame) => `Frame ${frame} to ${player}`,
    breaksNext: player => `${player} breaks the next frame`,
    playAgain: 'Rematch',
    stats: {
        title: 'Match statistics',
        points: 'Points',
        highestBreak: 'Highest break',
        bestRun: 'Best run',
        balls: 'Balls potted',
        potSuccess: 'Pot success',
        visits: 'Visits',
        fouls: 'Fouls',
        shots: 'Shots',
        duration: time => `Time: ${time}`,
    },
};
