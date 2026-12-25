import type { PenShape } from '../drawing/penPainter';
import { stepLines } from '../shots/shotLines';
import type { LineScene } from '../shots/shotLines';
import type { ApiBall, ApiDrawing, ApiPocket, ApiTurnToSpeak, XY } from '../api/types';

/*
 * What the commentator draws while speaking (SNKR-158): tags in the words, each just before the word it is drawn at, a few
 * of them after a semicolon. The words are read without them.
 *
 *   [6]              a ring round the ball
 *   [6>rb]           its way to the pocket (lt mt rt lb mb rb: left, middle, right; top, bottom)
 *   [9>rt/y0]        off the cushions in order (x0 the bottom one, x1 the top, y0 the left, y1 the right)
 *   [3+2>lt]         a combination: the 3 into the 2
 *   [x 16,94]        a cross, exactly here: up, right from the lower left corner of the cloth
 *   [~ 24,84 13 8 0] an area, somewhere here: its middle, half its height, half its width, turned by the degrees
 *   [wipe]           what is drawn goes out
 *
 * When the commentators are two (SNKR-173), each begins what it says with "1:" or "2:"; that is not read either.
 */

const TAG = /\[([^[\]]*)\]\s*/g;
/** Who speaks: at the beginning of a line or after a sentence, before a word */
const SPEAKER = /(^|\n|[.!?…"”]\s)\s*([12]):\s+(?=[\p{L}["„“])/gu;
/** The rail (ApiTable.rails) that stands for the whole side */
const SIDE_RAILS: Record<string, number> = { x0: 1, y0: 2, x1: 3, y1: 5 };

/** The name of a ball in the tags and in the facts of the table: the number (pool), the colour, a red with its id */
export function ballName(ball: Pick<ApiBall, 'id' | 'type' | 'number'>): string {
    return ball.number !== null ? String(ball.number) : ball.type === 'red' ? `r${ball.id}` : ball.type;
}

/** The name of a pocket in the tags: lt mt rt lb mb rb */
export function pocketName({ along, across }: Pick<ApiPocket, 'along' | 'across'>): string {
    return along[0] + across[0];
}

/**
 * A place in numbers among the words (up,right as in the facts of the table), with the preposition before it; a tag, a
 * list of numbers (2,3,4) and a decimal number with its unit (2,5 metra) are no such place.
 */
const TAG_OR_PLACE = /\[[^[\]]*\]|(?:(?<![\p{L}\d])(?:z|ze|przy|na|w|do|od|pod|koło|obok|from|at|near|on|to)\s+)?(?<![\p{L}\d.,:–-])\d{1,3},\s?\d{1,3}(?!\d|[.,:]\d|\s?%|\s(?:i|and)\s\d|\s(?:pół|procent|metr|centymetr|milimetr|cm|mm|m\b|sekund|minut|punkt|raz|obrot|średnic|stop|percent|met(?:er|re)|centimet|second|minute|point|times|feet|foot|inch))/giu;

/** The reds of snooker by the names of the tags (r10, r8 i r9): they have none to be said (SNKR-192) */
const TAG_OR_RED = /\[[^[\]]*\]|(?<![\p{L}\d])r\d{1,2}(?![\p{L}\d])(?:(?:,| i| oraz| and| or| albo) r\d{1,2}(?![\p{L}\d]))*/giu;

/** The words with no places in numbers: nobody can see where 18,23 is (SNKR-207), nor which red is r10; what was left out */
function withoutPlaces(text: string): { text: string; places: string[]; reds: string[] } {
    const places: string[] = [];
    const reds: string[] = [];
    const leaveOut = (from: string, what: RegExp, out: string[]): string => from.replace(what, found => {
        if (found.startsWith('[')) {
            return found;
        }
        out.push(found);
        return '';
    });
    const left = leaveOut(leaveOut(text, TAG_OR_PLACE, places), TAG_OR_RED, reds);
    if (!places.length && !reds.length) {
        return { text, places, reds };
    }
    return {
        reds,
        text: left
            .replace(/\(\s*\)/g, '')
            .replace(/,(?:\s*,)+/g, ',')
            .replace(/ {2,}/g, ' ')
            .replace(/ +([.,;:!?…])/g, '$1')
            // the sentence begins with its next word
            .replace(/(^|[.!?…]\s+)[\s,]*(\p{Ll})/gu, (_, before: string, letter: string) => before + letter.toUpperCase())
            .trimStart(),
        places,
    };
}

/** The words without the tags */
export function withoutTags(text: string): string {
    return readTags(withoutPlaces(speakersAsTags(text)).text).text;
}

/** Who speaks as a tag like the others, [@1] or [@2], and the words in one line */
function speakersAsTags(text: string): string {
    const tagged = text.replace(SPEAKER, '$1[@$2]');
    return tagged === text ? text : tagged.replace(/\s*\n\s*/g, ' ');
}

function readTags(text: string): { text: string; tags: { at: number; tag: string }[] } {
    const tags: { at: number; tag: string }[] = [];
    let words = '';
    let from = 0;
    for (const match of text.matchAll(TAG)) {
        words += text.slice(from, match.index);
        from = match.index + match[0].length;
        if (/^([.,;:!?…]|$)/.test(text.slice(from))) {
            // "to the corner, [6>rb], ..." is left with one comma
            words = words.trimEnd().replace(/[,;:]$/, '');
        }
        tags.push({ at: words.length, tag: match[1] });
    }
    return { text: (words + text.slice(from)).trimEnd(), tags };
}

/**
 * The words, what is drawn at which character of them, and who speaks from where (turns, only when they are two). A tag that is not understood and a place in numbers among the
 * words are left out and told in the problems: the words are said all the same, there is no time to give them again.
 *
 * @param names the names of the balls by their ids (ballName)
 */
export function readCommentary(text: string, scene: LineScene, names: readonly string[]): { text: string; drawings: ApiDrawing[]; turns: ApiTurnToSpeak[]; problems: string[] } {
    const { text: said, places, reds } = withoutPlaces(speakersAsTags(text));
    const { text: words, tags } = readTags(said);
    const drawings: ApiDrawing[] = [];
    const turns: ApiTurnToSpeak[] = [];
    const problems = [
        ...places.map(place => `"${place}" was not read aloud: say the place in words, the numbers go only into a tag`),
        ...reds.map(red => `"${red}" was not read aloud: say where the red is, its name goes only into a tag`),
    ];
    tags.forEach(({ at, tag }) => {
        if (tag.startsWith('@')) {
            if (!turns.length && at > 0) {
                turns.push({ at: 0, who: 0 });
            }
            turns.push({ at, who: Number(tag.slice(1)) - 1 });
            return;
        }
        if (turns.at(-1)?.who === 1) {
            problems.push(`[${tag}]: only 1 draws`);
            return;
        }
        const drawing: ApiDrawing = { at, shapes: [] };
        tag.split(';').map(each => each.trim()).filter(Boolean).forEach(each => {
            if (each === 'wipe') {
                drawing.wipe = true;
                return;
            }
            const shape = readShape(each, scene, names);
            if (typeof shape === 'string') {
                problems.push(`[${each}]: ${shape}`);
            } else {
                drawing.shapes.push(shape);
            }
        });
        if (drawing.shapes.length || drawing.wipe) {
            drawings.push(drawing);
        }
    });
    return { text: words, drawings, turns, problems };
}

/** The shape of the tag, or what is wrong with it */
function readShape(tag: string, scene: LineScene, names: readonly string[]): PenShape | string {
    const place = /^([x~])\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)((?:\s+-?[\d.]+)*)$/.exec(tag);
    if (place) {
        const [, kind, up, right, rest] = place;
        const at = placeAt(Number(up), Number(right), scene);
        if (!at) {
            return 'outside of the table';
        }
        if (kind === 'x') {
            return { kind: 'spot', at, radius: scene.balls[scene.cue]?.radius ?? 1 };
        }
        const [high, wide, turn = 0] = rest.trim().split(/\s+/).filter(Boolean).map(Number);
        return high > 0 && wide > 0 ? { kind: 'area', at, up: high, right: wide, turn } : 'an area is ~ up,right half-height half-width turn';
    }
    const [, balls, pocket, rails] = /^([a-z0-9+]+)(?:>([a-z]+)((?:\/[a-z0-9]+)*))?$/.exec(tag) ?? [];
    if (!balls) {
        return 'not understood';
    }
    const ids = balls.split('+').map(name => names.indexOf(name));
    const missing = balls.split('+').find((_, index) => !scene.balls[ids[index]]);
    if (missing !== undefined) {
        return `no ball ${missing} on the table`;
    }
    const via = ids.slice(0, -1);
    const id = ids[ids.length - 1];
    const ball = { ...scene.balls[id]! };
    if (!pocket) {
        return via.length ? 'a combination needs its pocket' : { kind: 'ball', ball, ways: [], through: [] };
    }
    const goal = scene.pockets.find(each => pocketName(each) === pocket);
    if (!goal) {
        return `no pocket ${pocket}: lt mt rt lb mb rb`;
    }
    const sides = rails.split('/').filter(Boolean);
    if (sides.some(side => !(side in SIDE_RAILS))) {
        return 'the cushions are x0 (bottom) x1 (top) y0 (left) y1 (right)';
    }
    const ways = stepLines({ ball: id, pocket: goal.id, ...(via.length ? { kind: 'combo', via } : {}), ...(sides.length ? { rails: sides.map(side => SIDE_RAILS[side]) } : {}) }, scene.balls[scene.cue], scene);
    if (ways[ways.length - 1]?.length !== sides.length + 2) {
        return 'the ball does not go there off these cushions';
    }
    return { kind: 'ball', ball, ways, through: via.map(each => ({ ...scene.balls[each]! })) };
}

/** The place up and right from the lower left corner of the cloth in table units; null: outside of the table */
function placeAt(up: number, right: number, { bounds }: LineScene): XY | null {
    const at = { x: bounds.x0 + up, y: bounds.y0 + right };
    return at.x >= bounds.x0 && at.x <= bounds.x1 && at.y >= bounds.y0 && at.y <= bounds.y1 ? at : null;
}
