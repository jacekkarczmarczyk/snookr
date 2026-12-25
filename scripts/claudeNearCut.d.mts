interface XY {
    x: number;
    y: number;
}

export function nearCutError(gap: number, sine: number): number;
export function nearCutTurn(cueBall: XY, direction: XY, radius: number, balls: readonly XY[], error: () => number): number;
