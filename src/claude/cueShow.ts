import type { ApiShot, XY } from '../api/types';

/*
 * What the cue of Claude does before a shot, as people do (SNKR-76): it tries other places, then it feathers. Nothing
 * is played here.
 */

/** One try of the cue in another place before the shot (SNKR-76): shown for hold … hold + spread ms */
const REHEARSAL = { hold: 700, spread: 500 };

/**
 * The feathering of a shown shot (SNKR-76): strokes back and forth, then a backswing longer for a stronger shot, a
 * pause and the strike. The times are ms, the lengths ball radii.
 */
const FEATHER = { strokes: 3, stroke: 280, length: 1.2, lengthPerPower: 1.5, backswing: 450, back: 2, backPerPower: 5, pause: 150, strike: 60, frame: 25 };

export function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Tries the cue in other places: a little off the aim, now and then with another spin, sometimes back to the first
 * idea.
 *
 * @param tries how many
 */
export async function rehearse(
    shot: Pick<ApiShot, 'aimAt' | 'spin'>, cueBall: XY, tries: number,
    { random, show, goesOn }: { random: () => number; show: (shot: Pick<ApiShot, 'aimAt' | 'spin'>) => void; goesOn: () => boolean },
): Promise<void> {
    const dx = shot.aimAt.x - cueBall.x;
    const dy = shot.aimAt.y - cueBall.y;
    let first: { degrees: number; spin: ApiShot['spin'] } | null = null;
    for (let attempt = 0; attempt < tries; attempt++) {
        if (!goesOn()) {
            return;
        }
        // back to the first try, or a direction 1 – 4° off the aim, now and then with another spin
        const back: boolean = first !== null && random() < 0.3;
        const degrees: number = first && back ? first.degrees : (random() < 0.5 ? -1 : 1) * (1 + 3 * random());
        const spin: ApiShot['spin'] = first && back
            ? first.spin
            : random() < 0.4
                ? { forward: Math.max(-0.7, Math.min(0.7, (shot.spin?.forward ?? 0) + (random() - 0.5))), side: (random() - 0.5) * 0.6 }
                : shot.spin;
        first ??= { degrees, spin };
        const angle = degrees * Math.PI / 180;
        show({
            aimAt: {
                x: cueBall.x + dx * Math.cos(angle) - dy * Math.sin(angle),
                y: cueBall.y + dx * Math.sin(angle) + dy * Math.cos(angle),
            },
            spin,
        });
        await sleep(REHEARSAL.hold + REHEARSAL.spread * random());
    }
}

/**
 * The cue goes back and forth at the cue ball a few times, then a backswing (longer for a stronger shot), a pause and
 * the strike. Stops early when it does not go on.
 *
 * @param show the cue drawn back so far (ball radii)
 */
export async function feather(power: number, show: (pull: number) => void, goesOn: () => boolean): Promise<void> {
    const animate = async (from: number, to: number, ms: number): Promise<boolean> => {
        const frames = Math.max(1, Math.round(ms / FEATHER.frame));
        for (let frame = 1; frame <= frames; frame++) {
            if (!goesOn()) {
                return false;
            }
            show(from + (to - from) * (1 - Math.cos(Math.PI * frame / frames)) / 2);
            await sleep(FEATHER.frame);
        }
        return true;
    };
    const length = FEATHER.length + FEATHER.lengthPerPower * power / 100;
    for (let stroke = 0; stroke < FEATHER.strokes; stroke++) {
        if (!await animate(0, length, FEATHER.stroke) || !await animate(length, 0, FEATHER.stroke)) {
            return;
        }
    }
    const back = FEATHER.back + FEATHER.backPerPower * power / 100;
    if (await animate(0, back, FEATHER.backswing)) {
        await sleep(FEATHER.pause);
        await animate(back, 0, FEATHER.strike);
    }
}
