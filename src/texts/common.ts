import type { PoolTableSize } from '../table/poolTable';
import type { Discipline } from '../table/disciplines';

/** What more than one part of the game says: the games and their tables, the general buttons. */
export interface CommonTexts {
    /** Label of the language switch */
    language: string;
    /** The × of the dialogs */
    close: string;
    disciplines: Record<Discipline, string>;
    defaultPlayerNames: readonly [string, string];
    /** The games by id (disciplines.ts) */
    games: Record<string, { name: string; description: string }>;
    /** The snooker tables (tableSize.ts) */
    tables: Record<string, string>;
    poolTables: Record<PoolTableSize, string>;
    /** The button of the whole screen (SNKR-188) */
    fullScreen: { enter: string; leave: string };
    menu: string;
    continue: string;
    playOn: string;
    backToMenu: string;
}

export const pl: CommonTexts = {
    language: 'Język',
    close: 'Zamknij',
    disciplines: { snooker: 'Snooker', pool: 'Bilard' },
    defaultPlayerNames: ['Gracz 1', 'Gracz 2'],
    games: {
        regular: { name: 'Snooker', description: 'Bile i stół w proporcjach prawdziwego snookera' },
        arcade: { name: 'Arcade', description: '10 czerwonych, duże bile, dłużej się toczą' },
        funky: { name: 'Funky', description: 'Ogromne łuzy narożne, 10 czerwonych' },
        black: { name: 'Czarna bila', description: 'Tylko biała i czarna, pojedynek na jedną bilę' },
        shootout: { name: 'Shoot Out', description: 'Frejm na 10 minut, 15 s na uderzenie, po faulu biała w ręku na całym stole' },
        '8ball': { name: '8-ball', description: 'Pełne kontra połówki, na koniec ósemka' },
        heyball: { name: 'Heyball', description: 'Chiński 8-ball: stół z ciasnymi łuzami, rozbicie spod bocznej bandy' },
        '9ball': { name: '9-ball', description: 'Najpierw zawsze najniższa, wygrywa dziewiątka' },
        '10ball': { name: '10-ball', description: 'Jak 9-ball, ale z zapowiadaniem uderzeń; do wyboru early ten' },
        onepocket: { name: 'One pocket', description: 'Każdy gracz wbija tylko do swojej łuzy' },
        bank: { name: 'Bank pool', description: 'Liczą się tylko bile wbite od bandy' },
        straight: { name: 'Straight pool', description: '14.1: każda bila to punkt, gra do 100' },
    },
    tables: { '12': '12 stóp', '9': '9 stóp', '9p': '9 stóp, bile pool' },
    poolTables: { '9': '9 stóp', '7': '7 stóp, amerykański', '7e': '7 stóp, angielski', '9h': '9 stóp, heyball' },
    fullScreen: { enter: 'Pełny ekran (F11)', leave: 'Zamknij pełny ekran (F11)' },
    menu: 'Menu',
    continue: 'Dalej',
    playOn: 'Graj dalej',
    backToMenu: 'Wróć do menu',
};

export const en: CommonTexts = {
    language: 'Language',
    close: 'Close',
    disciplines: { snooker: 'Snooker', pool: 'Pool' },
    defaultPlayerNames: ['Player 1', 'Player 2'],
    games: {
        regular: { name: 'Snooker', description: 'Balls and table in the proportions of real snooker' },
        arcade: { name: 'Arcade', description: '10 reds, big balls that roll longer' },
        funky: { name: 'Funky', description: 'Huge corner pockets, 10 reds' },
        black: { name: 'Black ball', description: 'Only the cue ball and the black, a duel for one ball' },
        shootout: { name: 'Shoot Out', description: 'A 10-minute frame, 15 s a shot, cue ball in hand anywhere after a foul' },
        '8ball': { name: '8-ball', description: 'Solids against stripes, the 8 to finish' },
        heyball: { name: 'Heyball', description: 'Chinese 8-ball: a table with tight pockets, the break from beside a side cushion' },
        '9ball': { name: '9-ball', description: 'Always the lowest ball first, the 9 wins' },
        '10ball': { name: '10-ball', description: 'Like 9-ball, but with called shots; early ten optional' },
        onepocket: { name: 'One pocket', description: 'Each player pots only into their own pocket' },
        bank: { name: 'Bank pool', description: 'Only balls banked off a rail count' },
        straight: { name: 'Straight pool', description: '14.1: every ball is a point, played to 100' },
    },
    tables: { '12': '12 ft', '9': '9 ft', '9p': '9 ft, pool balls' },
    poolTables: { '9': '9 ft', '7': '7 ft, American', '7e': '7 ft, English', '9h': '9 ft, heyball' },
    fullScreen: { enter: 'Full screen (F11)', leave: 'Leave full screen (F11)' },
    menu: 'Menu',
    continue: 'Continue',
    playOn: 'Play on',
    backToMenu: 'Back to menu',
};
