import type { ApiState } from '../../api/types';
import type { GameTool } from '../../desktop/host';

const number = (description: string, range: { minimum?: number; maximum?: number } = {}) => ({ type: 'number', description, ...range });
const integer = (description: string) => ({ type: 'integer', description });

const POINT = { type: 'object', properties: { x: number('up on the screen'), y: number('to the right') }, required: ['x', 'y'] };
const SPIN = { type: 'object', properties: { forward: number('top +, back -', { minimum: -1, maximum: 1 }), side: number('right +, left -', { minimum: -1, maximum: 1 }) }, required: ['forward', 'side'] };
const WHY = { type: 'string', description: 'why this shot, a few words' };
const NEXT = {
    type: 'array',
    description: 'your plan after this shot: the next balls in order, with where the cue ball should stop for each (drawn on the table)',
    items: { type: 'object', properties: { ball: integer('the ball'), pocket: integer('the id of the pocket'), cue_ball_from: { ...POINT, description: 'where the cue ball should be to play it' } }, required: ['ball'] },
    maxItems: 5,
};

/** The tools of a player: what the game has and the level lets it do */
export function playerTools(state: ApiState, simulations: number | null): GameTool[] {
    const shot = {
        aim: { ...POINT, description: 'the point the cue ball is sent to (the ghost ball)' },
        power: number('0 to 100', { minimum: 1, maximum: 100 }),
        spin: SPIN,
        place: { ...POINT, description: 'the cue ball in hand: where to put it' },
        ball: integer('the ball you mean to pot (declared when the rules ask for it)'),
        pocket: integer('the id of its pocket'),
        rails: { type: 'array', items: { type: 'integer' }, description: 'bank pool: the rails the ball goes off, in order' },
        safety: { type: 'boolean', description: 'declare a safety (when allowed)' },
        push_out: { type: 'boolean', description: 'declare a push out (when allowed)' },
    };
    return [
        {
            name: 'play',
            description: 'Plays a numbered option of your turn: places the cue ball, declares, shoots. Waits until the balls stop and tells what came of it.',
            inputSchema: { type: 'object', properties: { option: integer('its number'), power: number('instead of the power of the option', { minimum: 1, maximum: 100 }), spin: SPIN, safety: shot.safety, why: WHY, next: NEXT }, required: ['option'] },
        },
        {
            name: 'shoot',
            description: 'Plays your own shot: places the cue ball in hand, declares, shoots. Waits until the balls stop and tells what came of it.',
            inputSchema: { type: 'object', properties: { ...shot, difficulty: number('how hard it looks to you', { minimum: 0, maximum: 1 }), why: WHY, next: NEXT }, required: ['aim', 'power'] },
        },
        ...(simulations ? [{
            name: 'simulate',
            description: 'Tries shots without playing them, without the error of your hand; your level limits how many. Tells what each would give.',
            inputSchema: { type: 'object', properties: { shots: { type: 'array', items: { type: 'object', properties: shot, required: ['aim', 'power'] }, minItems: 1, maxItems: 20 } }, required: ['shots'] },
        }] : []),
        {
            name: 'choose',
            description: 'Answers the open question with the option of the index.',
            inputSchema: { type: 'object', properties: { index: integer('from 0') }, required: ['index'] },
        },
        ...(state.clocks.shot ? [{
            name: 'extend_clock',
            description: 'Takes the extension of the shot clock, once a frame.',
            inputSchema: { type: 'object', properties: {} },
        }] : []),
        {
            name: 'concede',
            description: 'Gives the frame up. Only when it cannot be won any more.',
            inputSchema: { type: 'object', properties: {} },
        },
    ];
}
