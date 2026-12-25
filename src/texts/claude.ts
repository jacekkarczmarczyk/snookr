/** Claude playing and commentating. */
export interface ClaudeTexts {
    /** Claude held back from its next move (SNKR-153): the button, the card over the table */
    holdClaude: { hold: string; release: string; title: string; note: string };
    /** Claude playing (src/claude) */
    claude: {
        levels: Record<'amateur' | 'club' | 'pro' | 'master' | 'efren', string>;
        /** What the level means, under its name in the list of the welcome screen */
        levelHints: Record<'amateur' | 'club' | 'pro' | 'master' | 'efren', string>;
        /** The short name of the level, in the chip under the name of the player */
        levelShort: Record<'amateur' | 'club' | 'pro' | 'master' | 'efren', string>;
        /** The traits of a player one by one (SNKR-142): the way there from the list of the levels, the dialog */
        traits: {
            customize: string;
            customizeHint: string;
            title: string;
            /** Instead of the name of the level */
            own: string;
            names: Record<'accuracy' | 'touch' | 'eye' | 'head' | 'courage', string>;
            hints: Record<'accuracy' | 'touch' | 'eye' | 'head' | 'courage', string>;
            /** What the trait gives on the table, under the slider while it is held: lines, the numbers in them in gold */
            meanings: {
                /** Potted of 100: a straight pot from nearby, a long cut */
                accuracy(easy: number, long: number): string[];
                /** How far from its place the cue ball stops (cm), the straight pot played very hard */
                touch(off: number, hard: number): string[];
                eye(bank: number): string[];
                /** The balls planned; the shots the player sees go by the level with the nearest head (LEVELS of scripts/claudeRoutes.mjs) */
                head(depth: number, sees: 'amateur' | 'club' | 'pro' | 'master' | 'efren'): string[];
                courage(value: number): string[];
            };
            done: string;
        };
        /** The switch of the welcome screen: who plays now, and what a click makes of it */
        humanPlays: string;
        claudePlays: string;
        /** The default name of Claude; numbered when Claude plays against Claude */
        name(number: number | null): string;
        /** Who speaks the commentary of the match (SNKR-83) */
        commentator: string;
        /** The card of Claude not connected (SNKR-102): the title with the names of the players of Claude */
        notConnected(names: readonly string[]): string;
        /** Where to paste the words of the card */
        connectHint: string;
        withCommentary: string;
        withoutCommentary: string;
        /** The words for the session of Claude Code that plays: the port of the game, the players to play for */
        connectPrompt(port: number, players: readonly { number: number; name: string; level: string }[]): string;
        /** Where to paste the words of the commentator, and the words: another session (SNKR-158) */
        commentatorHint: string;
        commentatorPrompt(port: number): string;
        copy: string;
        copied: string;
        hide: string;
        /** The game runs Claude by itself and something is wrong with it: the button that tries again */
        retry: string;
        /** The clocks wait for Claude */
        clocksWait: string;
        /** The chip of the level when no session plays for the player */
        away: string;
        /** The dialog before the match: the match waits for Claude to connect */
        connectTitle: string;
        waitingForClaude(names: readonly string[]): string;
        cancel: string;
        /** Starts the match without waiting for Claude */
        playNow: string;
    };
}

export const pl: ClaudeTexts = {
    holdClaude: { hold: 'Wstrzymaj Claude’a: poczeka z następnym ruchem', release: 'Niech Claude gra', title: 'Claude czeka', note: 'Nie zagra, dopóki mu nie pozwolisz' },
    claude: {
        levels: { amateur: 'amator', club: 'klub', pro: 'zawodowiec', master: 'mistrz', efren: 'Efren Reyes?? c\'mon he\'s just a kid lol!' },
        levelHints: {
            amateur: 'wbija nieźle, słabo prowadzi białą, jedna bila naprzód, sprawdza 1 uderzenie',
            club: 'pewna ręka, plan na dwie bile, sprawdza do 10 uderzeń',
            pro: 'rzadko pudłuje, plan na trzy bile, sprawdza do 100 uderzeń',
            master: 'gra z doświadczenia, niczego nie sprawdza, ręka pewniejsza niż u zawodowca',
            efren: 'bez błędów, sprawdza do 1000 uderzeń',
        },
        levelShort: { amateur: 'amator', club: 'klub', pro: 'pro', master: 'mistrz', efren: 'Efren' },
        traits: {
            customize: 'dostosuj…',
            customizeHint: 'własny zawodnik: celność, wyczucie, oko, głowa i odwaga osobno',
            title: 'Zawodnik',
            own: 'własny',
            names: { accuracy: 'Celność', touch: 'Wyczucie', eye: 'Oko', head: 'Głowa', courage: 'Odwaga' },
            hints: {
                accuracy: 'czy bila leci tam, gdzie celował',
                touch: 'siła i rotacja: czy biała staje, gdzie miała; słabe psuje też celność mocnych uderzeń',
                eye: 'ocena odbić od band (duble i kicki) i cięć z bardzo bliska',
                head: 'ile bil planuje i jakie zagrania widzi',
                courage: 'mało: częściej odstawna, dużo: atakuje także trudne bile',
            },
            meanings: {
                accuracy: (easy, long) => [`Prosta bila z bliska: wbija ${easy} na 100`, `Długie cięcie przez pół stołu: ${long} na 100`],
                touch: (off, hard) => [
                    off < 0.5 ? 'Biała staje dokładnie tam, gdzie miała' : off === Infinity ? 'Biała zwykle wpada do łuzy' : `Biała staje zwykle ${Math.round(off)} cm od miejsca, w którym miała`,
                    `Prosta bila z bliska grana bardzo mocno: ${hard} na 100`,
                ],
                eye: bank => [`Dubel pod kątem do narożnej łuzy: ${bank} na 100`],
                head: (depth, sees) => [
                    `Planuje ${depth} ${depth === 1 ? 'bilę' : depth < 5 ? 'bile' : 'bil'} naprzód`,
                    `Widzi: ${{
                        amateur: 'kicki i duble od jednej bandy, proste kombinacje',
                        club: 'kicki do dwóch band, duble od jednej, proste kombinacje',
                        pro: 'kicki i duble do dwóch band, kombinacje trzech bil',
                        master: 'kicki i duble do dwóch band, proste kombinacje',
                        efren: 'kicki do trzech band, duble do dwóch, kombinacje trzech bil',
                    }[sees]}`,
                ],
                courage: value => [
                    value < 20 ? 'Gra odstawną, gdy bila nie jest prawie pewna'
                        : value < 40 ? 'Woli odstawną od trudniejszej bili'
                            : value < 60 ? 'Atakuje, gdy szansa jest rozsądna, inaczej odstawna'
                                : value < 80 ? 'Próbuje też trudnych bil, odstawna rzadko'
                                    : 'Atakuje prawie zawsze, odstawna tylko bez wyjścia',
                ],
            },
            done: 'Gotowe',
        },
        humanPlays: 'Gra człowiek (kliknij: Claude)',
        claudePlays: 'Gra Claude (kliknij: człowiek)',
        name: number => number === null ? 'Claude' : `Claude ${number}`,
        commentator: 'Komentator',
        notConnected: names => `${names.join(' i ')}: Claude nie jest połączony`,
        connectHint: 'Claude gra przez sesję Claude Code otwartą w katalogu gry. Wklej jej:',
        withCommentary: 'Z komentarzem',
        withoutCommentary: 'Bez komentarza',
        connectPrompt: (port, players) => {
            const who = players.map(player => `gracza ${player.number} (${player.name}, poziom ${player.level})`).join(' i ');
            return `Zagraj w Snookr na porcie ${port} za ${who}.`;
        },
        commentatorHint: 'Komentator to osobna sesja Claude Code. Otwórz drugą w katalogu gry i wklej jej:',
        commentatorPrompt: port => `Komentuj mecz w Snookr na porcie ${port}.`,
        copy: 'Kopiuj',
        copied: 'Skopiowano',
        hide: 'Ukryj',
        retry: 'Spróbuj ponownie',
        clocksWait: 'Zegar czeka, aż Claude się połączy.',
        away: 'nie jest połączony',
        connectTitle: 'Połącz Claude\'a',
        waitingForClaude: names => `Czekam, aż Claude się połączy (${names.join(', ')}). Mecz zacznie się sam.`,
        cancel: 'Anuluj',
        playNow: 'Graj bez czekania',
    },
};

export const en: ClaudeTexts = {
    holdClaude: { hold: 'Hold Claude: it waits with its next move', release: 'Let Claude play', title: 'Claude waits', note: 'It will not play till you let it' },
    claude: {
        levels: { amateur: 'amateur', club: 'club', pro: 'professional', master: 'master', efren: 'Efren Reyes?? c\'mon he\'s just a kid lol!' },
        levelHints: {
            amateur: 'pots fairly well, little control of the cue ball, one ball ahead, tries 1 shot first',
            club: 'a steady hand, two balls ahead, tries up to 10 shots first',
            pro: 'rarely misses, three balls ahead, tries up to 100 shots first',
            master: 'plays from experience, tries nothing first, a surer hand than the pro',
            efren: 'no errors, tries up to 1000 shots first',
        },
        levelShort: { amateur: 'amateur', club: 'club', pro: 'pro', master: 'master', efren: 'Efren' },
        traits: {
            customize: 'customize…',
            customizeHint: 'your own player: accuracy, touch, eye, head and courage one by one',
            title: 'The player',
            own: 'custom',
            names: { accuracy: 'Accuracy', touch: 'Touch', eye: 'Eye', head: 'Head', courage: 'Courage' },
            hints: {
                accuracy: 'whether the ball goes where it was aimed',
                touch: 'power and spin: whether the cue ball stops where it should; a weak one spoils the aim of hard shots too',
                eye: 'judging the cushions (banks and kicks) and cuts from very near',
                head: 'how many balls it plans and which shots it sees',
                courage: 'low: a safety more often, high: goes for hard pots too',
            },
            meanings: {
                accuracy: (easy, long) => [`A straight pot from nearby: makes ${easy} of 100`, `A long cut over half the table: ${long} of 100`],
                touch: (off, hard) => [
                    off < 0.5 ? 'The cue ball stops exactly where it should' : off === Infinity ? 'The cue ball mostly goes in' : `The cue ball usually stops ${Math.round(off)} cm from where it should`,
                    `A straight pot from nearby played very hard: ${hard} of 100`,
                ],
                eye: bank => [`A bank at an angle to a corner pocket: ${bank} of 100`],
                head: (depth, sees) => [
                    `Plans ${depth} ${depth === 1 ? 'ball' : 'balls'} ahead`,
                    `Sees: ${{
                        amateur: 'kicks and banks off one cushion, simple combinations',
                        club: 'kicks off up to two cushions, banks off one, simple combinations',
                        pro: 'kicks and banks off up to two cushions, combinations of three balls',
                        master: 'kicks and banks off up to two cushions, simple combinations',
                        efren: 'kicks off up to three cushions, banks off two, combinations of three balls',
                    }[sees]}`,
                ],
                courage: value => [
                    value < 20 ? 'Plays safe unless the pot is almost certain'
                        : value < 40 ? 'Prefers a safety to a harder pot'
                            : value < 60 ? 'Attacks with a reasonable chance, else a safety'
                                : value < 80 ? 'Tries hard pots too, seldom a safety'
                                    : 'Attacks almost always, a safety only with no way out',
                ],
            },
            done: 'Done',
        },
        humanPlays: 'A human plays (click: Claude)',
        claudePlays: 'Claude plays (click: a human)',
        name: number => number === null ? 'Claude' : `Claude ${number}`,
        commentator: 'Commentator',
        notConnected: names => `${names.join(' and ')}: Claude is not connected`,
        connectHint: 'Claude plays through a Claude Code session open in the folder of the game. Paste this there:',
        withCommentary: 'With commentary',
        withoutCommentary: 'No commentary',
        connectPrompt: (port, players) => {
            const who = players.map(player => `player ${player.number} (${player.name}, level ${player.level})`).join(' and ');
            return `Play Snookr on port ${port} for ${who}.`;
        },
        commentatorHint: 'The commentator is a session of its own. Open another Claude Code in the folder of the game and paste this there:',
        commentatorPrompt: port => `Commentate the match of Snookr on port ${port}.`,
        copy: 'Copy',
        copied: 'Copied',
        hide: 'Hide',
        retry: 'Try again',
        clocksWait: 'The clock waits until Claude connects.',
        away: 'not connected',
        connectTitle: 'Connect Claude',
        waitingForClaude: names => `Waiting for Claude to connect (${names.join(', ')}). The match starts by itself.`,
        cancel: 'Cancel',
        playNow: 'Play without waiting',
    },
};
