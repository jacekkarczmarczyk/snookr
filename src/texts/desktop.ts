/** The desktop app. */
export interface DesktopTexts {
    /** The settings of the desktop app (SNKR-183) */
    appSettings: {
        title: string; checking: string; chooseProgram: string; findProgram: string; check: string; playerModel(player: number): string; olderModels: string; modelsNote: string;
        replays: string; chooseFolder: string; usualFolder: string; showFolder: string; saveReplays: string;
        problems: { notInstalled: string; noFile(path: string): string; notClaude(path: string): string };
    };
    /** The updates of the app (SNKR-186) */
    updates: {
        newer(version: string): string; yours(version: string): string; install: string; installing: string; read: string; hide: string; news(version: string): string;
        check: string; checkNow: string; checking: string; current: string; never: string; checksum: string; failed(error: string): string;
    };
}

export const pl: DesktopTexts = {
    appSettings: {
        title: 'Ustawienia aplikacji',
        checking: 'Szukam Claude Code…',
        chooseProgram: 'Wskaż plik…',
        findProgram: 'Znajdź sam',
        check: 'Sprawdź ponownie',
        playerModel: player => `Claude, gracz ${player}`,
        olderModels: 'Starsze',
        modelsNote: 'Modele liczą się od następnego meczu. Mecz zużywa limit Twojego konta Claude: im większy model, tym szybciej.',
        replays: 'Powtórki',
        chooseFolder: 'Wybierz folder…',
        usualFolder: 'Domyślny folder',
        showFolder: 'Pokaż folder',
        saveReplays: 'Zapisuj każdy mecz',
        problems: {
            notInstalled: 'Nie ma tu Claude Code. Zainstaluj go i zaloguj się w nim, albo wskaż, gdzie jest.',
            noFile: path => `Nie ma pliku ${path}`,
            notClaude: path => `To nie jest Claude Code: ${path}`,
        },
    },
    updates: {
        newer: version => `Jest nowa wersja: ${version}`,
        yours: version => `Masz wersję ${version}. Gra zamknie się na chwilę i wróci już nowa.`,
        install: 'Zainstaluj',
        installing: 'Pobieram i sprawdzam nową wersję…',
        read: 'Co nowego?',
        hide: 'Pomiń tę wersję',
        news: version => `Co nowego w wersji ${version}`,
        check: 'Szukaj nowych wersji raz na dobę',
        checkNow: 'Sprawdź teraz',
        checking: 'Sprawdzam…',
        current: 'To najnowsza wersja.',
        never: 'Wersja deweloperska: nie aktualizuje się sama.',
        checksum: 'Pobrany plik różni się od wydanego, więc go nie uruchomiłem. Spróbuj jeszcze raz.',
        failed: error => `Nie udało się: ${error}`,
    },
};

export const en: DesktopTexts = {
    appSettings: {
        title: 'App settings',
        checking: 'Looking for Claude Code…',
        chooseProgram: 'Choose the file…',
        findProgram: 'Find it yourself',
        check: 'Check again',
        playerModel: player => `Claude, player ${player}`,
        olderModels: 'Older',
        modelsNote: 'The models count from the next match. A match uses the limit of your Claude account: the bigger the model, the faster.',
        replays: 'Replays',
        chooseFolder: 'Choose the folder…',
        usualFolder: 'The usual folder',
        showFolder: 'Show the folder',
        saveReplays: 'Save every match',
        problems: {
            notInstalled: 'Claude Code is not here. Install it and log in, or show where it is.',
            noFile: path => `There is no file ${path}`,
            notClaude: path => `This is not Claude Code: ${path}`,
        },
    },
    updates: {
        newer: version => `There is a new version: ${version}`,
        yours: version => `You have version ${version}. The game closes for a moment and comes back new.`,
        install: 'Install',
        installing: 'Downloading and checking the new version…',
        read: 'What is new?',
        hide: 'Skip this version',
        news: version => `What is new in version ${version}`,
        check: 'Look for new versions once a day',
        checkNow: 'Check now',
        checking: 'Checking…',
        current: 'This is the latest version.',
        never: 'The version for development: it does not update itself.',
        checksum: 'The file downloaded is not the one released, so it was not started. Try once more.',
        failed: error => `It did not work: ${error}`,
    },
};
