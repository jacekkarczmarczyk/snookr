/**
 * How the table looks (SNKR-30): the classic tournament table (mahogany, the game always had it) or one of the four
 * modern looks (tableLooks.ts), and the colour of the cloth. Only the look: the geometry the balls play on is the same.
 */
export const TABLE_LOOKS = ['classic', 'pro', 'oak', 'steel', 'walnut'] as const;
export type TableLook = typeof TABLE_LOOKS[number];

export const CLOTH_COLORS = ['green', 'blue', 'electric', 'burgundy'] as const;
export type ClothColor = typeof CLOTH_COLORS[number];

export interface TableAppearance {
    look: TableLook;
    cloth: ClothColor;
}

/** The cloth before the light: r, g, b */
export const CLOTH_RGB: Record<ClothColor, [number, number, number]> = {
    green: [30, 118, 60],
    blue: [24, 86, 152],
    electric: [18, 112, 182],
    burgundy: [112, 26, 36],
};

/** The cloth each look comes with (chosen again when the look changes) */
export const LOOK_CLOTH: Record<TableLook, ClothColor> = {
    classic: 'green',
    pro: 'blue',
    oak: 'green',
    steel: 'electric',
    walnut: 'burgundy',
};

export const CLASSIC_APPEARANCE: TableAppearance = Object.freeze({ look: 'classic', cloth: 'green' });

export function normalizeLook(value: unknown): TableLook {
    return TABLE_LOOKS.includes(value as TableLook) ? value as TableLook : 'classic';
}

/** The cloth chosen, or the one of the look */
export function normalizeCloth(value: unknown, look: TableLook): ClothColor {
    return CLOTH_COLORS.includes(value as ClothColor) ? value as ClothColor : LOOK_CLOTH[look];
}
