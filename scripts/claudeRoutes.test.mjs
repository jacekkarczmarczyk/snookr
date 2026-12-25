import { describe, expect, it } from 'vitest';
import { LATER_CUSHIONS as laterCushionsOfGame } from '../src/claude/eyeError';
import { cushionImpact, cushionResult } from '../src/physics/cushionImpact';
import { speedFromUnits, speedToUnits } from '../src/physics/realPhysics';
import { bridgeTrouble as bridgeOfGame } from '../src/shots/cueBridge';
import { CLAUDE_LEVELS, seededRandom } from '../src/players/levels';
import { offersOf } from './claudeOffers.mjs';
import { findPositions } from './claudePosition.mjs';
import { bridgeTrouble, choose, cushion, findRoutes, follow, isLastPot, LATER_CUSHIONS, LEVELS, planStep, sceneOf, throwOf } from './claudeRoutes.mjs';
import { findPots } from './claudeShots.mjs';

const R = 1.08857;
const mouth = (x1, y1, x2, y2, radius) => ({ from: { x: x1, y: y1 }, to: { x: x2, y: y2 }, radius });
/** The 9 ft table as `state` gives it */
const TABLE = {
    pool: { x0: 4, x1: 52.381, y0: 4, y1: 100.762, headStringY: 76.571 },
    pockets: [
        { id: 0, along: 'middle', across: 'top', mouth: mouth(52.6098, 49.6716, 52.6098, 55.0903, 0.2288) },
        { id: 1, along: 'middle', across: 'bottom', mouth: mouth(3.7712, 49.6716, 3.7712, 55.0903, 0.2288) },
        { id: 2, along: 'left', across: 'top', mouth: mouth(49.0117, 3.1569, 53.224, 7.3692, 0.8431) },
        { id: 3, along: 'left', across: 'bottom', mouth: mouth(3.1569, 7.3692, 7.3692, 3.1569, 0.8431) },
        { id: 4, along: 'right', across: 'top', mouth: mouth(49.0117, 101.605, 53.224, 97.3927, 0.8431) },
        { id: 5, along: 'right', across: 'bottom', mouth: mouth(7.3692, 101.605, 3.1569, 97.3927, 0.8431) },
    ],
};

/** The balls as [number, x, y] (0: the cue ball); in the rotation games the lowest is on */
function state(balls, { game = { name: '9ball', rules: 'box' }, notes = [[], []] } = {}) {
    const lowest = Math.min(...balls.map(([number]) => number).filter(Boolean));
    const rotation = /^(9|10)ball/.test(game.name);
    return {
        game,
        notes,
        maxShotPower: 6.0493,
        players: [{ level: 'pro' }, { level: null }],
        balls: balls.map(([number, x, y], id) => ({ id, type: number ? 'pool' : 'white', number: number || null, x, y, radius: R, potted: false, legalFirst: number > 0 && (!rotation || number === lowest) })),
        table: TABLE,
        turn: { phase: 'aiming', inHandZone: null, callOptions: null },
    };
}

const kinds = routes => routes.map(route => route.kind);

describe('the routes of Claude (SNKR-108, SNKR-123)', () => {
    it('has the impact on a cushion of the game', () => {
        for (const [vt, vn, ut, un, w] of [[0.5, 1, 0.5, 1, 0], [1.2, 0.7, 1.2, 0.7, 0.4], [0.3, 4, 0, 0, -1], [2, 2, 1, -1, 0]]) {
            // the game has units a step, the search m/s
            const [a, b, c, d, e] = [vt, vn, ut, un, w].map(speedToUnits);
            cushionImpact(a, b, c, d, e, 0.28);
            const off = cushion({ vt, vn, ut, un, w });
            [off.vt, off.vn, off.ut, off.un, off.w].forEach((value, index) => expect(value).toBeCloseTo(speedFromUnits(cushionResult[index]), 6));
        }
    });

    it('has the hand of the levels of the game', () => {
        for (const [id, level] of Object.entries(CLAUDE_LEVELS)) {
            expect(LEVELS[id]).toMatchObject({ aim: level.aimSigma, aimPerPower: level.aimPerPower, eye: level.eyeSigma, power: level.powerSigma, spin: level.spinSigma, bridge: level.bridge, blunder: level.blunderRate });
        }
        // the eye errs more from the second cushion on (SNKR-143)
        expect(LATER_CUSHIONS).toBe(laterCushionsOfGame);
    });

    it('has the awkward bridge of the game (SNKR-127)', () => {
        const random = seededRandom(3);
        const rails = { x0: 0, x1: 50, y0: 0, y1: 100 };
        for (let i = 0; i < 200; i++) {
            const cueBall = { x: 1 + (i % 2 ? 48 : 4) * random(), y: 1 + 98 * random() };
            const balls = [{ x: 1 + 48 * random(), y: 1 + 98 * random() }, { x: cueBall.x + 2.5, y: cueBall.y + 1 }];
            const angle = 2 * Math.PI * random();
            const direction = { x: Math.cos(angle), y: Math.sin(angle) };
            expect(bridgeTrouble(cueBall, direction, 1, rails, balls)).toBeCloseTo(bridgeOfGame(cueBall, direction, 1, rails, balls), 12);
        }
    });

    it('gives a pot a smaller chance with the cue ball frozen to the cushion behind it', () => {
        // the same straight pot to the corner, once with a ball right behind the cue ball
        const chance = balls => findRoutes({ ...state(balls), players: [{ level: 'amateur' }, { level: null }] }, 0).routes.find(route => route.kind === 'pot' && route.number === 1 && route.pocket === 3)?.chance ?? 0;
        const free = [[0, 28, 28], [1, 14, 14]];
        expect(chance([...free, [9, 29.6, 29.6]])).toBeLessThan(chance(free));
    }, 30000);

    it('gives a cut a smaller chance with the cue ball very near the ball, not a straight pot (SNKR-146)', () => {
        // the 1 on the line of the corner, the cue ball so many diameters from it, off the line by the cut
        const chance = (gap, cut, eye) => {
            const back = (45 + cut) * Math.PI / 180;
            const along = Math.cos(cut * Math.PI / 180);
            const way = 2 * R * (Math.sqrt(along ** 2 - 1 + (gap + 1) ** 2) - along);
            const ghost = 22 + 2 * R * Math.SQRT1_2;
            const table = state([[0, ghost + way * Math.cos(back), ghost + way * Math.sin(back)], [1, 22, 22], [9, 28, 90]]);
            const errors = { ...LEVELS.club, eye };
            const { routes } = findRoutes({ ...table, players: [{ level: 'club', claude: { sees: 'club', errors } }, { level: null }] }, 0);
            return routes.find(route => route.kind === 'pot' && route.number === 1 && route.pocket === 3).chance;
        };
        expect(chance(0.3, 45, 1)).toBeLessThan(chance(0.3, 45, 0) - 0.05);
        expect(chance(0.3, 0, 1)).toBe(chance(0.3, 0, 0));
        expect(chance(4, 45, 1)).toBe(chance(4, 45, 0));
    }, 30000);

    // WPA 5.5: the 9 potted off the lowest ball wins the frame
    it('chooses the combination on the 9 by the pocket, not the straight pot of the ball on', () => {
        // the 1 on the way to the 9 in the jaws of the corner; the 1 also has a pot of its own
        const table = state([[0, 28, 32], [1, 14, 15.5], [9, 8.5, 9]]);
        const { routes } = findRoutes(table, 0);
        const combo = routes.find(route => route.kind === 'combo' && route.number === 9);
        expect(combo).toMatchObject({ pocket: 3, via: 1, wins: true });
        expect(choose(findPots(table, 0).pots, routes).choice).toMatchObject({ kind: 'combo', number: 9 });
    });

    // WPA 5.5
    it.each(['club', 'pro'])('gives the %s player the easy combination on the 9 as the choice', level => {
        const table = { ...state([[0, 28, 32], [1, 14, 15.5], [9, 8.5, 9]]), players: [{ level }, { level: null }] };
        expect(offersOf(table, 0).choice).toMatchObject({ kind: 'combo', number: 9, wins: true });
    });

    it('sees a carom: the cue ball goes off the ball on into the 9', () => {
        const { routes } = findRoutes(state([[0, 20, 44], [1, 20, 22], [9, 7, 7.2]]), 0);
        expect(routes.find(route => route.kind === 'carom')).toMatchObject({ number: 9, via: 1, pocket: 3 });
    });

    it('sees a bank and a kick when the straight pots are closed', () => {
        // the 1 near a long cushion opposite the middle pocket
        const bank = findRoutes(state([[0, 28, 70], [1, 10, 45]]), 0);
        expect(kinds(bank.routes)).toContain('bank');
        // the 1 in the jaws of the corner, the 2 on the way
        const kick = findRoutes(state([[0, 10, 60], [1, 6.8, 6.8], [2, 8.5, 35]]), 0);
        expect(kick.routes.some(route => route.kind === 'kick' && route.cushions >= 1)).toBe(true);
    });

    it('gives the kiss off the cushion first the chance measured in the game, less than it counts (SNKR-123)', () => {
        // the 1 off the long cushion into the 5 and into the corner; a player without errors
        const { routes } = findRoutes(state([[0, 11.14, 43.312], [1, 7.463, 26.181], [5, 7.514, 12.861]]), 0, 'efren');
        expect(routes.find(route => route.kind === 'kiss' && route.number === 1 && route.pocket === 3)).toMatchObject({ chance: 0.85 });
    });

    it('gives the rails of the ball and of the cue ball, and the step of the plan to draw them (SNKR-151)', () => {
        const bank = findRoutes(state([[0, 28, 70], [1, 10, 45]]), 0).routes.find(route => route.kind === 'bank');
        expect(bank.rails.length).toBeGreaterThan(0);
        expect(planStep(bank)).toEqual({ ball: 1, pocket: bank.pocket, kind: 'bank', rails: bank.rails });
        const kick = findRoutes(state([[0, 10, 60], [1, 6.8, 6.8], [2, 8.5, 35]]), 0).routes.find(route => route.kind === 'kick');
        expect(kick.cueRails).toHaveLength(kick.cushions);
        expect(planStep(kick)).toMatchObject({ kind: 'kick', cueRails: kick.cueRails });
        expect(planStep({ ball: 4, pocket: 3, viaBall: 1, kind: 'combo-cushion' })).toEqual({ ball: 4, pocket: 3, kind: 'combo', via: [1] });
        // a straight pot of findPots has no kind
        expect(planStep({ ball: 4, pocket: 3, aim: {} })).toEqual({ ball: 4, pocket: 3, kind: 'pot' });
    });

    it('gives the way out of a snooker off a cushion, only without a straight pot', () => {
        const hidden = findRoutes(state([[0, 28, 80], [1, 28, 30], [2, 25.9, 60], [3, 28.1, 60], [4, 30.3, 60]]), 0);
        expect(hidden.escapes[0]).toMatchObject({ kind: 'escape', number: 1 });
        expect(findRoutes(state([[0, 20, 20], [1, 10, 10]]), 0).escapes).toEqual([]);
    });

    it('looks as far as the level: the amateur one cushion, no more', () => {
        const table = state([[0, 28, 80], [1, 28, 30], [2, 25.9, 60], [3, 28.1, 60], [4, 30.3, 60]]);
        const { routes, escapes } = findRoutes(table, 0, 'amateur');
        expect([...routes, ...escapes].every(route => (route.cushions ?? 0) <= 1)).toBe(true);
    });

    it('counts the chance with the errors of the player from the state, not of the name of the level (SNKR-142)', () => {
        const table = state([[0, 20, 60], [1, 30, 30]]);
        const chance = claude => {
            const players = [{ level: 'club', ...(claude ? { claude } : {}) }, { level: null }];
            return Math.max(0, ...findRoutes({ ...table, players }, 0).routes.filter(route => route.kind === 'pot').map(route => route.chance));
        };
        const none = { aim: 0, aimPerPower: 0, eye: 0, power: 0, spin: 0, bridge: 0, blunder: 0 };
        expect(chance({ sees: 'amateur', errors: none })).toBe(1);
        expect(chance(null)).toBeLessThan(1);
        expect(chance({ sees: 'club', errors: { ...none, aim: 1 } })).toBeLessThan(chance(null));
    });

    // WPA 4.4: in 8-ball the 8 is potted last; the balls of the opponent do not count
    it('pots only the own group in 8-ball, never the 8 before', () => {
        const notes = [[{ kind: 'group', group: 'low' }], [{ kind: 'group', group: 'high' }]];
        const { routes } = findRoutes(state([[0, 28, 32], [1, 14, 15.5], [8, 8.5, 9], [3, 40, 80], [12, 45, 92]], { game: { name: '8ball', rules: 'wpa' }, notes }), 0);
        expect(routes.length).toBeGreaterThan(0);
        expect(routes.every(route => route.number < 8)).toBe(true);
    });

    // WPA 13.5: the ball hit first, off a cushion; the rails next to the pocket at the end are not called
    it('in bank pool gives only banks, with the rails to call', () => {
        const { routes } = findRoutes(state([[0, 28, 70], [1, 10, 45], [2, 40, 30]], { game: { name: 'bank', rules: 'short' } }), 0);
        expect(routes.length).toBeGreaterThan(0);
        expect(routes.every(route => route.kind === 'bank' && route.rails.length > 0)).toBe(true);
    });

    // WPA 12.4: only the balls in the own foot pocket count
    it('in one-pocket plays into the own pocket', () => {
        const notes = [[{ kind: 'pocket', side: 'left' }], [{ kind: 'pocket', side: 'right' }]];
        const { routes } = findRoutes(state([[0, 28, 60], [1, 14, 20], [2, 44, 18]], { game: { name: 'onepocket', rules: 'wpa' }, notes }), 0);
        expect(routes.length).toBeGreaterThan(0);
        expect(routes.every(route => route.pocket === 3)).toBe(true);
    });

    describe('behind a ball of the opponent that hangs in a pocket (SNKR-219)', () => {
        const notes = [[{ kind: 'group', group: 'low' }], [{ kind: 'group', group: 'high' }]];
        // the 12 in the jaws, the own 3 straight behind it, the cue ball straight behind the 3; the others away from there
        const table = (rules, level = 'pro', one = 9.27, cue = 20.05) => ({
            ...state([[0, cue, cue], [3, one, one], [12, 6.19, 6.19], [5, 40, 90], [8, 28, 80]], { game: { name: '8ball', rules }, notes }),
            players: [{ level }, { level: null }],
        });
        const both = found => found.routes.find(({ kind, number, pocket }) => kind === 'kiss' && number === 3 && pocket === 3);

        it('follows the cue ball that comes up to the object ball and pushes it in', () => {
            const scene = sceneOf(table('wpa'));
            const shot = follow(scene, scene.cue, 225, 15, LEVELS.efren, { forward: 0.7, side: 0 });
            expect(shot.potted.map(({ ball }) => ball.number)).toEqual([12, 3]);
            expect(shot.potted[1].history.map(({ by, to }) => [by.type, to.number])).toEqual([['white', 3], ['white', 3]]);
            // with the back spin the cue ball stays, so does the 3
            const drawn = follow(scene, scene.cue, 225, 15, LEVELS.efren, { forward: -0.7, side: 0 });
            expect(drawn.potted.map(({ ball }) => ball.number)).toEqual([12]);
            expect(drawn.stopped.filter(({ type }) => type !== 'white').map(({ number }) => number)).toEqual([3]);
        });

        it.each(['club', 'pro'])('offers the %s player to pot both, from near with the top spin', level => {
            const found = findRoutes(table('wpa', level), 0);
            expect(both(found).chance).toBeGreaterThan(level === 'pro' ? 0.9 : 0.6);
            expect(both(findRoutes(table('wpa', 'club'), 0)).spin.forward).toBeGreaterThan(0);
        });

        it('offers to leave the own ball by the pocket, for the opponent to have it in the way', () => {
            const { hangers } = offersOf(table('wpa'), 0);
            expect(hangers).toHaveLength(1);
            expect(hangers[0]).toMatchObject({ kind: 'hanger', number: 3, gone: 12, pocket: 3 });
            expect(hangers[0].chance).toBeGreaterThan(0.9);
            expect(planStep(hangers[0])).toEqual({ ball: hangers[0].ball, kind: 'safety' });
        });

        // Blackball 8.13(a): a foul without an own ball; Old EPA 5: always a foul
        it('keeps to the rules that make a ball of the opponent a foul', () => {
            const blackball = findRoutes(table('blackball'), 0);
            expect(blackball.hangers).toEqual([]);
            expect(both(blackball)).toBeDefined();
            const english = findRoutes(table('english'), 0);
            expect(english.hangers).toEqual([]);
            expect(both(english)).toBeUndefined();
        });

        // WPA 5: any ball potted off the lowest one counts, the combination is there already
        it('leaves no ball behind in the rotation games', () => {
            const { hangers, routes } = findRoutes(state([[0, 20.05, 20.05], [1, 9.27, 9.27], [5, 6.19, 6.19]]), 0);
            expect(hangers).toEqual([]);
            expect(routes.find(({ number }) => number === 5)).toMatchObject({ kind: 'combo', pocket: 3 });
        });
    });

    // WPA 1.7: a ball potted on a called safety stays down and the opponent comes to the table
    it('plays the sure pot on a safety when it leaves no next ball and the opponent snookered (SNKR-166)', () => {
        const D = 2 * R + 0.05;
        // the 3 by the corner, the 8 behind the cue ball hides the cluster of the opponent with the own 5 in the middle
        const cluster = [9, 10, 11, 12, 13].map((number, k) => [number, 33.4 + D * 1.05 * Math.cos(0.75 + k * 0.4 * Math.PI), 37.6 + D * 1.05 * Math.sin(0.75 + k * 0.4 * Math.PI)]);
        const choiceOf = (balls, { rules = 'wpa', safety = true } = {}) => {
            const table = state([[0, 11.6, 11.6], [3, 8, 8], ...balls], { game: { name: '8ball', rules }, notes: [[{ kind: 'group', group: 'low' }], [{ kind: 'group', group: 'high' }]] });
            const callOptions = safety ? { pocket: true, safety: true } : null;
            return offersOf({ ...table, players: [{ level: 'club' }, { level: null }], turn: { ...table.turn, callOptions } }, 0).choice;
        };
        const hidden = [[8, 13.3, 13.3], [5, 33.4, 37.6], ...cluster];
        expect(choiceOf(hidden)).toMatchObject({ number: 3, pocket: 3, onSafety: true });
        // no safety is called in the other rules
        expect(choiceOf(hidden, { rules: 'wepf', safety: false }).onSafety).toBeUndefined();
        // a next ball by the other corner; a ball of the opponent in sight
        expect(choiceOf([...hidden, [6, 8, 94]]).onSafety).toBeUndefined();
        expect(choiceOf([...hidden, [14, 40, 10]]).onSafety).toBeUndefined();
    }, 30000);

    it('prefers a likely straight pot to a route, a route to a hopeless pot, and nothing to a poor chance', () => {
        const pot = { ball: 1, pocket: 3 };
        const straight = chance => ({ kind: 'pot', ball: 1, pocket: 3, chance });
        const bank = chance => ({ kind: 'bank', ball: 1, pocket: 0, chance });
        expect(choose([pot], [bank(0.9), straight(0.6)]).choice).toMatchObject({ pocket: 3, chance: 0.6 });
        expect(choose([pot], [bank(0.6), straight(0.2)]).choice).toMatchObject({ kind: 'bank' });
        expect(choose([pot], [bank(0.3), straight(0.2)]).choice).toBeNull();
    });

    it('aims a far cut so that the friction of the balls sends the ball into the pocket (SNKR-228)', () => {
        // told 99 % and never made: the 1 cut by 32° to the middle pocket
        const table = state([[0, 24.9, 11.1], [1, 27.6, 22.6], [2, 27.6, 57.7], [3, 30.7, 7.7], [4, 44.2, 95.9], [5, 44.8, 47.3]]);
        const falls = ({ aim, power }) => follow(sceneOf(table), table.balls[0], Math.atan2(aim.y - 11.1, aim.x - 24.9) * 180 / Math.PI, power, LEVELS.efren).potted.map(({ ball, pocket }) => [ball.number, pocket.id]);
        expect(falls(findPots(table, 0).pots.find(({ pocket }) => pocket === 0))).toEqual([]);
        const pot = offersOf(table, 0).pots.find(({ pocket }) => pocket === 0);
        expect(falls(pot)).toEqual([[1, 0]]);
        expect(pot.chance).toBeGreaterThan(0.9);
    });

    it('counts less throw for a hard shot, none for a straight one (SNKR-228)', () => {
        const thrown = (cut, power) => throwOf(cut, power, 20, 6.0493);
        expect(thrown(0, 8)).toBe(0);
        expect(thrown(30, 8)).toBeGreaterThan(thrown(30, 30));
        expect(thrown(30, 8)).toBeGreaterThan(thrown(10, 8));
        // the friction of the balls is 0.118 at the most
        expect(thrown(30, 8)).toBeLessThan(0.118 * 180 / Math.PI);
    });

    it('does not take a ball that goes off the jaw of one pocket into another for a pot (SNKR-228)', () => {
        // the 5 by the jaw of the middle pocket: told 99 % to the opposite one, never made in the game
        const table = state([[0, 29.6, 78.14], [5, 51.09, 50.48], [8, 45.7, 15.43], [9, 32.07, 29.35], [6, 23.21, 22.95], [7, 29.61, 29.84]]);
        const { pots, routes } = offersOf(table, 0);
        expect([...pots, ...routes].filter(({ number, pocket, kind, chance }) => number === 5 && pocket === 1 && kind === 'pot' && chance)).toEqual([]);
    });

    it('pots the ball that hangs in the jaws also at a cut too thin for the straight pots (SNKR-108)', () => {
        // the cue ball beside the 1, over 55° off the way to the corner
        const table = state([[0, 6.92, 7.08], [1, 5.635, 4.829], [9, 30, 60]]);
        table.table = { ...TABLE, pockets: TABLE.pockets.map(pocket => (pocket.id === 3 ? { ...pocket, x: 3.13, y: 3.13 } : pocket)) };
        expect(findPots(table, 0).pots.filter(pot => pot.pocket === 3)).toEqual([]);
        const { choice, pots } = offersOf(table, 0);
        expect(choice).toMatchObject({ kind: 'pot', number: 1, pocket: 3 });
        expect(choice.chance).toBeGreaterThan(0.9);
        expect(pots).toContainEqual(choice);
    });

    it('knows the last ball, where there is nothing to think about (SNKR-154)', () => {
        const last = state([[0, 20, 20], [9, 10, 10]]);
        const pot = { number: 9, chance: 0.9 };
        expect(isLastPot(last, 0, pot)).toBe(true);
        expect(isLastPot(last, 0, { number: 9, place: { x: 20, y: 20 }, difficulty: 0.2 })).toBe(true);
        expect(isLastPot(last, 0, { ...pot, chance: 0.4 })).toBe(false);
        expect(isLastPot(last, 0, { ...pot, kind: 'bank' })).toBe(false);
        expect(isLastPot(last, 0, null)).toBe(false);
        expect(isLastPot(state([[0, 20, 20], [8, 30, 30], [9, 10, 10]]), 0, pot)).toBe(false);
        // the next rack goes on
        expect(isLastPot(state([[0, 20, 20], [9, 10, 10]], { game: { name: 'straight' } }), 0, pot)).toBe(false);
        // WPA 4.4: the 8 after the own group, whatever the opponent has left
        const eight = (balls, group) => isLastPot(state(balls, { game: { name: '8ball' }, notes: [[{ kind: 'group', group }], []] }), 0, { number: 8, chance: 0.9 });
        expect(eight([[0, 20, 20], [8, 10, 10], [12, 30, 30]], 'low')).toBe(true);
        expect(eight([[0, 20, 20], [8, 10, 10], [12, 30, 30]], 'high')).toBe(false);
    });

    describe('with the cue ball in hand (SNKR-212)', () => {
        const inHand = (balls, level, options) => {
            const table = state(balls, options);
            return { ...table, players: [{ level }, { level: null }], turn: { ...table.turn, phase: 'inHand', inHandZone: 'anywhere' } };
        };
        /** The straight pots of the 2 from where the cue ball stops after the pot of the 1 played without an error */
        const after = (table, { place, aim, power, spin }) => {
            const { rest, potted } = follow(sceneOf(table), place, Math.atan2(aim.y - place.y, aim.x - place.x) * 180 / Math.PI, power, { ...LEVELS.efren, after: 4 }, spin);
            expect(potted.map(({ ball }) => ball.number)).toEqual([1]);
            return findPots(state([[0, rest.x, rest.y], ...table.balls.slice(2).map(({ number, x, y }) => [number, x, y])]), 0).pots;
        };
        // the 1 near the corner, the 2 at the other end of the table
        const FAR = [[0, 28, 60], [1, 9, 10], [2, 44, 86], [9, 28, 30]];

        it.each(['club', 'pro'])('the %s player stops the cue ball for the next ball', level => {
            const table = inHand(FAR, level);
            const { choice, considered } = offersOf(table, 0);
            expect(choice).toMatchObject({ number: 1, next: 2 });
            expect(choice.chance).toBeGreaterThan(0.85);
            const [next] = after(table, choice);
            expect(next).toMatchObject({ number: 2 });
            expect(next.cueDiameters).toBeLessThan(25);
            expect(considered[0]).toMatchObject({ aimAt: choice.aim, power: choice.power, cueBallAt: choice.place });
            // the place for the pot alone left it at the other end
            const [before] = after(table, { ...findPots(table, 0).pots[0] });
            expect(before?.cueDiameters ?? Infinity).toBeGreaterThan(next.cueDiameters);
        });

        it('the amateur plays the pot alone, in the middle of the cue ball', () => {
            const { choice } = offersOf(inHand(FAR, 'amateur'), 0);
            expect(choice).toMatchObject({ number: 1 });
            expect(choice.spin).toBeUndefined();
        });

        it('has no next ball after the last one', () => {
            const { choice, last } = offersOf(inHand([[0, 28, 60], [9, 12, 14]], 'pro'), 0);
            expect(choice).toMatchObject({ number: 9, wins: true });
            expect(choice.next).toBeUndefined();
            expect(last).toBe(true);
        });

        // WPA 4.4: the own group, then the 8
        it('in 8-ball goes on to the own group, then to the 8', () => {
            const options = { game: { name: '8ball', rules: 'wpa' }, notes: [[{ kind: 'group', group: 'low' }], [{ kind: 'group', group: 'high' }]] };
            const next = balls => findPositions(inHand(balls, 'pro', options), 0)[0];
            expect(next([[0, 28, 60], [1, 9, 10], [3, 40, 80], [8, 28, 40], [12, 30, 20]]).next).toBeLessThan(8);
            expect(next([[0, 28, 60], [1, 9, 10], [8, 28, 40], [12, 30, 20]])).toMatchObject({ number: 1, next: 8 });
        });

        // WPA 13.5, 12.4: a straight pot may not count there
        it('leaves bank pool and one-pocket as they were', () => {
            expect(findPositions(inHand(FAR, 'pro', { game: { name: 'bank', rules: 'short' } }), 0)).toBeNull();
            expect(findPositions(inHand(FAR, 'pro', { game: { name: 'onepocket', rules: 'wpa' } }), 0)).toBeNull();
        });
    });

    it('says it works on a pool table only', () => {
        expect(findRoutes({ ...state([[0, 28, 60]]), table: { pool: null, pockets: [] } }, 0).error).toContain('pool table');
    });
});
