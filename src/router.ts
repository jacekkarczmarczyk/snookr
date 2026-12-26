import { createRouter, createWebHistory } from 'vue-router';
import type { Router } from 'vue-router';
import type { GameController } from './match/GameController';
import { HUMAN, parseSeat } from './players/seats';
import { loadGameOptions, saveGameOptions } from './vue/gameOptions';
import { saveLastGame } from './vue/lastGame';
import { GAME_ALIASES, isPlayable, normalizeClock, normalizeReds, normalizeRules, normalizeTable } from './table/disciplines';
import { gameLocation, normalizeBreaks, tableAppearance } from './vue/gameChoices';
import { GameView } from './vue/GameView';
import { TrainingView } from './vue/TrainingView';
import { WelcomeView } from './vue/WelcomeView';

/**
 * The welcome screen (/), the games (/game/:discipline/:game) and the training (/training/:discipline/:game); a refresh
 * opens the same game again (as a new match). Addresses of games that cannot be played lead to the welcome screen.
 */
export function createSnookrRouter(controller: GameController): Router {
    const gameState = controller.getGameState();
    // every match started, from the welcome screen or from an address, is the one the welcome screen opens with (SNKR-114)
    const onStart: GameController['startMatch'] = (game, names, raceTo, reds, table, rules = '', clock = false, seats = [HUMAN, HUMAN], breaks = 'alternate') => {
        saveLastGame(game, names, raceTo, reds, table, rules, clock, seats, breaks);
        saveGameOptions(game, { reds, table, rules, clock, breaks });
        // the look of the table as last chosen for the game (the start dialog, SNKR-30)
        controller.setTableAppearance(tableAppearance(game, table, loadGameOptions(game)));
        return controller.startMatch(game, names, raceTo, reds, table, rules, clock, seats, breaks);
    };

    const onTrain: GameController['startTraining'] = (game, reds, table, rules = '') => {
        controller.setTableAppearance(tableAppearance(game, table, loadGameOptions(game)));
        return controller.startTraining(game, reds, table, rules);
    };

    const router = createRouter({
        history: createWebHistory(import.meta.env.BASE_URL),
        routes: [
            {
                path: '/',
                name: 'welcome',
                component: WelcomeView,
                props: () => ({ gameState, onStart, onMenu: controller.showWelcome.bind(controller) }),
            },
            {
                path: '/game/:discipline/:game',
                name: 'game',
                component: GameView,
                props: route => ({
                    gameId: controller.getGameId(),
                    gameState,
                    game: route.params.game,
                    reds: normalizeReds(String(route.params.game), route.query.reds),
                    table: normalizeTable(String(route.params.game), route.query.table, normalizeRules(String(route.params.game), route.query.rules)),
                    rules: normalizeRules(String(route.params.game), route.query.rules),
                    clock: normalizeClock(String(route.params.game), normalizeRules(String(route.params.game), route.query.rules), route.query.clock),
                    seats: [parseSeat(route.query.p1), parseSeat(route.query.p2)],
                    breaks: normalizeBreaks(route.query.breaks),
                    onStart,
                    onChoose: controller.choose.bind(controller),
                    onConcede: controller.concede.bind(controller),
                    onExtendShotClock: controller.extendShotClock.bind(controller),
                    onHoldClaude: controller.holdClaude.bind(controller),
                    onStartTrial: controller.startTrial.bind(controller),
                    onEndTrial: controller.endTrial.bind(controller),
                    onReplayShot: controller.replayLastShot.bind(controller),
                    onPauseReplay: controller.pauseReplay.bind(controller),
                    onConfirmLeave: controller.confirmLeave.bind(controller),
                    onContinueMatch: controller.continueMatch.bind(controller),
                }),
            },
            {
                path: '/training/:discipline/:game',
                name: 'training',
                component: TrainingView,
                props: route => ({
                    gameId: controller.getGameId(),
                    gameState,
                    training: controller.training,
                    game: route.params.game,
                    reds: normalizeReds(String(route.params.game), route.query.reds),
                    table: normalizeTable(String(route.params.game), route.query.table, normalizeRules(String(route.params.game), route.query.rules)),
                    rules: normalizeRules(String(route.params.game), route.query.rules),
                    onTrain,
                    onReplay: controller.replayTraining.bind(controller),
                    onPauseReplay: controller.pauseReplay.bind(controller),
                    onStepReplay: controller.stepReplay.bind(controller),
                    onEndReplay: controller.endTrial.bind(controller),
                    onChoose: controller.choose.bind(controller),
                    onConfirmLeave: controller.confirmLeave.bind(controller),
                }),
            },
            { path: '/:pathMatch(.*)*', redirect: { name: 'welcome' } },
        ],
    });

    router.beforeEach(to => {
        const renamed = GAME_ALIASES[String(to.params.game)];
        const isGame = to.name === 'game' || to.name === 'training';
        if (isGame && renamed) {
            return { ...to, params: { ...to.params, game: renamed } };
        }
        if (isGame && !isPlayable(String(to.params.discipline), String(to.params.game))) {
            return { name: 'welcome' };
        }

        // the old addresses: /#regular
        const oldGame = /^#([a-z]+)$/.exec(to.hash)?.[1];
        if (to.name === 'welcome' && oldGame && GAME_ALIASES[oldGame]) {
            return gameLocation('snooker', GAME_ALIASES[oldGame]);
        }
        if (to.name === 'welcome' && oldGame) {
            return isPlayable('snooker', oldGame) ? gameLocation('snooker', oldGame) : { name: 'welcome' };
        }

        return true;
    });

    return router;
}
