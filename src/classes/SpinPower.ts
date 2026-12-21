export class SpinPower {
    private _forwardSpinPower = 0;
    private _sideSpinPower = 0;

    constructor(forwardSpinPower = 0, sideSpinPower = 0) {
        this.setPower(forwardSpinPower, sideSpinPower);
    }

    setPower(forwardSpinPower: number, sideSpinPower: number): void {
        const scale = Math.max(1, Math.sqrt(forwardSpinPower ** 2 + sideSpinPower ** 2));

        this._forwardSpinPower = forwardSpinPower / scale;
        this._sideSpinPower = sideSpinPower / scale;
    }

    getForwardSpinPower(): number {
        return this._forwardSpinPower;
    }

    setForwardSpinPower(value: number): void {
        this.setPower(value, this._sideSpinPower);
    }

    changeForwardSpinPower(delta: number): void {
        let newForwardSpinPower = this._forwardSpinPower + delta;
        if (this._sideSpinPower ** 2 + newForwardSpinPower ** 2 > 1) {
            newForwardSpinPower = Math.sign(delta) * Math.sqrt(1 - this._sideSpinPower ** 2);
        }
        this.setPower(newForwardSpinPower, this._sideSpinPower);
    }

    getSideSpinPower(): number {
        return this._sideSpinPower;
    }

    setSideSpinPower(value: number): void {
        this.setPower(this._forwardSpinPower, value);
    }

    changeSideSpinPower(delta: number): void {
        let newSideSpinPower = this._sideSpinPower + delta;
        if (this._forwardSpinPower ** 2 + newSideSpinPower ** 2 > 1) {
            newSideSpinPower = Math.sign(delta) * Math.sqrt(1 - this._forwardSpinPower ** 2);
        }
        this.setPower(this._forwardSpinPower, newSideSpinPower);
    }

    clear(): void {
        this.setPower(0, 0);
    }
}
