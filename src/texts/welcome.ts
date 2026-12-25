/** The welcome screen and the dialog after Play. */
export interface WelcomeTexts {
    /** Under the logo */
    tagline: string;
    playerName: string;
    reds(count: number): string;
    /** The variants of the rules of the pool games, by "game.variant" (poolGames.ts) */
    variants: Record<string, string>;
    noClock: string;
    clock(seconds: number): string;
    /** Who breaks the next frame (SNKR-75) */
    breaks: Record<'alternate' | 'winner', string>;
    /** The dialog after Play: the names of the choices, the buttons */
    start: { reds: string; rules: string; breakBox: string; threeBalls: string; onSpot: string; yes: string; no: string; clock: string; table: string; breaks: string; look: string; cloth: string; play: string; back: string; groups: Record<'rules' | 'table', string> };
    /** The looks of the table and the colours of the cloth (SNKR-30) */
    tableLooks: Record<'classic' | 'pro' | 'oak' | 'steel' | 'walnut', string>;
    cloths: Record<'green' | 'blue' | 'electric' | 'burgundy', string>;
    /** The accuracy of the hand of a human (SNKR-36): on the list under the name, its short form in the badge, what it does */
    accuracy: Record<'levels' | 'short' | 'hints', Record<'exact' | 'pro' | 'club' | 'amateur', string>>;
    raceTo: string;
    play: string;
    soon: string;
}

export const pl: WelcomeTexts = {
    tagline: 'Snooker · Bilard',
    playerName: 'Imię gracza',
    reds: count => `${count} czerw.`,
    variants: {
        '8ball.wpa': 'WPA',
        '8ball.wepf': 'International',
        '8ball.blackball': 'Blackball',
        '8ball.english': 'English',
        'heyball.easybreak': 'Łatwiejsze rozbicie',
        'heyball.ihpa': 'IHPA, 4 bile za linię',
        '10ball.wpa': 'WPA · no early ten',
        '10ball.early': 'Early ten',
        'onepocket.wpa': 'WPA',
        'bank.short': '9 bil · do 5',
        'bank.full': '15 bil · do 8',
        'straight.wpa': 'WPA',
    },
    noClock: 'Bez zegara',
    clock: seconds => `Zegar ${seconds} s`,
    breaks: { alternate: 'Na zmianę', winner: 'Zwycięzca' },
    start: {
        reds: 'Czerwone', rules: 'Odmiana', breakBox: 'Break box', threeBalls: 'Reguła 3 bil przy rozbiciu', onSpot: 'Na punkcie', yes: 'Tak', no: 'Nie', clock: 'Zegar', table: 'Rozmiar', breaks: 'Następnego frejma rozbija', look: 'Wygląd', cloth: 'Sukno', play: 'Graj', back: 'Wstecz',
        groups: { rules: 'Reguły', table: 'Stół' },
    },
    tableLooks: { classic: 'Klasyczny', pro: 'Pro', oak: 'Dąb', steel: 'Grafit', walnut: 'Orzech' },
    cloths: { green: 'Zielone', blue: 'Niebieskie', electric: 'Błękitne', burgundy: 'Bordowe' },
    accuracy: {
        levels: { exact: 'bez błędu', pro: 'zawodowiec', club: 'klub', amateur: 'amator' },
        short: { exact: 'bez błędu', pro: 'pro', club: 'klub', amateur: 'amator' },
        hints: {
            exact: 'kij trafia białą tam, gdzie ustawiony spin, jakkolwiek prowadzisz mysz',
            pro: 'krzywy ruch myszy lekko przesuwa punkt trafienia: trochę bocznej rotacji',
            club: 'krzywy ruch wyraźnie daje boczną rotację i zabiera siłę; duch bili i spin rozmyte',
            amateur: 'każde skrzywienie ruchu mocno psuje uderzenie; duch bili i spin mocno rozmyte',
        },
    },
    raceTo: 'Race to',
    play: 'Graj',
    soon: 'Wkrótce',
};

export const en: WelcomeTexts = {
    tagline: 'Snooker · Pool',
    playerName: 'Player name',
    reds: count => `${count} reds`,
    variants: {
        '8ball.wpa': 'WPA',
        '8ball.wepf': 'International',
        '8ball.blackball': 'Blackball',
        '8ball.english': 'English',
        'heyball.easybreak': 'Easier break',
        'heyball.ihpa': 'IHPA, 4 over the line',
        '10ball.wpa': 'WPA · no early ten',
        '10ball.early': 'Early ten',
        'onepocket.wpa': 'WPA',
        'bank.short': '9 balls · to 5',
        'bank.full': '15 balls · to 8',
        'straight.wpa': 'WPA',
    },
    noClock: 'No shot clock',
    clock: seconds => `Shot clock ${seconds} s`,
    breaks: { alternate: 'Alternate', winner: 'The winner' },
    start: {
        reds: 'Reds', rules: 'Variant', breakBox: 'Break box', threeBalls: 'Three-ball rule on the break', onSpot: 'On the spot', yes: 'Yes', no: 'No', clock: 'Shot clock', table: 'Size', breaks: 'Next frame breaks', look: 'Look', cloth: 'Cloth', play: 'Play', back: 'Back',
        groups: { rules: 'Rules', table: 'Table' },
    },
    tableLooks: { classic: 'Classic', pro: 'Pro', oak: 'Oak', steel: 'Graphite', walnut: 'Walnut' },
    cloths: { green: 'Green', blue: 'Blue', electric: 'Electric blue', burgundy: 'Burgundy' },
    accuracy: {
        levels: { exact: 'exact', pro: 'professional', club: 'club', amateur: 'amateur' },
        short: { exact: 'exact', pro: 'pro', club: 'club', amateur: 'amateur' },
        hints: {
            exact: 'the tip meets the cue ball where the spin is set, however you move the mouse',
            pro: 'a crooked stroke of the mouse moves the tip a little: some side spin',
            club: 'a crooked stroke gives clear side spin and takes power; the ghost ball and the spin blurred',
            amateur: 'every crooked stroke spoils the shot badly; the ghost ball and the spin very blurred',
        },
    },
    raceTo: 'Race to',
    play: 'Play',
    soon: 'Coming soon',
};
