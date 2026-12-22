import { describe, expect, it } from 'vitest';
import { ShotLog } from './ShotLog';
import { ball, position } from './testing';

describe('shot log queries', () => {
    const at = position();

    // WPA Rules of Play 3.3 No Rail After Contact: after the contact some ball must be driven to a rail
    it('a rail before the contact does not count as a rail after contact', () => {
        const white = ball('white');
        const red = ball('red');
        const log = new ShotLog();
        log.add([
            { type: 'cushion', ball: white, element: 0, position: at },
            { type: 'balls', ball1: red, ball2: white, position1: at, position2: at },
        ]);

        expect(log.getFirstContact()?.ball).toBe(red);
        expect(log.isRailAfterContact()).toBe(false);
        expect(log.getCushionsAfterContact()).toEqual([]);
    });

    // WPA Rules of Play 3.3: the cue ball reaching a rail after the contact counts too
    it('the cue ball to a rail after the contact is a rail after contact', () => {
        const white = ball('white');
        const red = ball('red');
        const log = new ShotLog();
        log.add([
            { type: 'balls', ball1: white, ball2: red, position1: at, position2: at },
            { type: 'cushion', ball: white, element: 2, position: at },
        ]);

        expect(log.isRailAfterContact()).toBe(true);
    });

    // WPA Rules of Play 4.3(d), 5.3: the number of object balls driven to a rail on the break, each ball once
    it('counts every object ball to a cushion once, without the cue ball', () => {
        const white = ball('white');
        const one = ball('red');
        const two = ball('yellow');
        const log = new ShotLog();
        log.add([
            { type: 'balls', ball1: white, ball2: one, position1: at, position2: at },
            { type: 'cushion', ball: one, element: 0, position: at },
            { type: 'cushion', ball: white, element: 1, position: at },
            { type: 'cushion', ball: one, element: 3, position: at },
            { type: 'cushion', ball: two, element: 1, position: at },
        ]);

        expect(log.getObjectBallsToCushion()).toEqual([one, two]);
        expect(log.getCushionsOf(one)).toEqual([0, 3]);
    });

    // WPA Rules of Play 13.5: a valid bank - the called ball must not touch another ball
    it('lists the balls a ball touched', () => {
        const white = ball('white');
        const one = ball('red');
        const two = ball('yellow');
        const log = new ShotLog();
        log.add([
            { type: 'balls', ball1: white, ball2: one, position1: at, position2: at },
            { type: 'balls', ball1: two, ball2: one, position1: at, position2: at },
        ]);

        expect(log.getContactsOf(one)).toEqual([white, two]);
        expect(log.getContactsOf(white)).toEqual([one]);
    });

    it('no contact: no first contact and no rail after contact', () => {
        const log = new ShotLog();
        log.add([{ type: 'cushion', ball: ball('white'), element: 0, position: at }]);

        expect(log.getFirstContact()).toBeNull();
        expect(log.isRailAfterContact()).toBe(false);
    });
});
