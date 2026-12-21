import type { RouteLocationRaw } from 'vue-router';
import type { SnookrUiGame } from './SnookrUiGameList';

export type Discipline = 'snooker' | 'pool';

export const GAMES: Record<Discipline, SnookrUiGame[]> = {
    snooker: [
        { id: 'regular', name: 'Klasyczny', description: '15 czerwonych, standardowe bile' },
        { id: 'real', name: 'Turniejowy', description: 'Małe bile w proporcjach prawdziwego stołu' },
        { id: 'arcade', name: 'Arcade', description: '10 czerwonych, duże bile, dłużej się toczą' },
        { id: 'funky', name: 'Funky', description: 'Ogromne łuzy narożne, 10 czerwonych' },
        { id: 'black', name: 'Czarna bila', description: 'Tylko biała i czarna, pojedynek na jedną bilę' },
    ],
    // not implemented yet: shown as "coming soon"
    pool: [
        { id: '8ball', name: '8-ball', description: 'Pełne kontra połówki, na koniec ósemka' },
        { id: '9ball', name: '9-ball', description: 'Najpierw zawsze najniższa, wygrywa dziewiątka' },
        { id: '10ball', name: '10-ball', description: 'Jak 9-ball, ale z zapowiadaniem uderzeń' },
        { id: '10ball-ne', name: 'No early ten', description: '10-ball: wcześnie wbita dziesiątka wraca na stół' },
        { id: 'onepocket', name: 'One pocket', description: 'Każdy gracz wbija tylko do swojej łuzy' },
        { id: 'bank', name: 'Bank pool', description: 'Liczą się tylko bile wbite od bandy' },
        { id: 'straight', name: 'Straight pool', description: '14.1: każda bila to punkt, gra do 100' },
    ],
};

export const AVAILABLE: Record<Discipline, boolean> = { snooker: true, pool: false };

/**
 * Address of a game, e.g. /game/snooker/regular (see router.ts).
 */
export function gameLocation(discipline: string, game: string): RouteLocationRaw {
    return { name: 'game', params: { discipline, game } };
}

/**
 * Whether the game can be played (pool games are not implemented yet).
 */
export function isPlayable(discipline: string, gameId: string): boolean {
    return discipline in GAMES
        && AVAILABLE[discipline as Discipline]
        && GAMES[discipline as Discipline].some(game => game.id === gameId);
}
