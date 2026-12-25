import type { TablePot } from './TablePot';

export class TablePots {
    private _pots: TablePot[] = [];

    constructor(pots: TablePot[] = []) {
        this.setPots(pots);
    }

    setPots(pots: TablePot[]): this {
        this._pots = pots;
        return this;
    }

    getPots(): TablePot[] {
        return this._pots;
    }
}
