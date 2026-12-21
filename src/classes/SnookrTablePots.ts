import type { SnookrTablePot } from './SnookrTablePot';

export class SnookrTablePots {
    private _pots: SnookrTablePot[] = [];

    constructor(pots: SnookrTablePot[] = []) {
        this.setPots(pots);
    }

    setPots(pots: SnookrTablePot[]): this {
        this._pots = pots;
        return this;
    }

    getPots(): SnookrTablePot[] {
        return this._pots;
    }
}
