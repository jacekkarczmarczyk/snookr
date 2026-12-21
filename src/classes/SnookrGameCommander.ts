import type { SnookrGame } from './SnookrGame';

export class SnookrGameCommander {
    constructor(private readonly snookrGame: SnookrGame) {
    }

    getGame(): SnookrGame {
        return this.snookrGame;
    }
}

export class SnookrGameCommandChangeSideSpin {
    constructor(private readonly delta: number) {
    }

    getDelta(): number {
        return this.delta;
    }
}

export class SnookrGameCommandChangeForwardSpin {
    constructor(private readonly delta: number) {
    }

    getDelta(): number {
        return this.delta;
    }
}

export class SnookrGameCommandSetSpin {
    constructor(private readonly forwardSpinValue: number, private readonly sideSpinValue: number) {
    }

    getForwardSpinValue(): number {
        return this.forwardSpinValue;
    }

    getSideSpinValue(): number {
        return this.sideSpinValue;
    }
}

export class SnookrGameCommandPrepareWhitePosition {
    constructor(private readonly x: number, private readonly y: number) {
    }

    getX(): number {
        return this.x;
    }

    getY(): number {
        return this.y;
    }
}

export class SnookrGameCommandSetWhitePosition {
    constructor(private readonly x: number, private readonly y: number) {
    }

    getX(): number {
        return this.x;
    }

    getY(): number {
        return this.y;
    }
}

export class SnookrGameCommandSetGhostPosition {
    constructor(private readonly x: number, private readonly y: number) {
    }

    getX(): number {
        return this.x;
    }

    getY(): number {
        return this.y;
    }
}

export class SnookrGameCommandSetCueDistanceAndSpeed {
    constructor(private readonly distance: number, private readonly speed: number) {
    }

    getDistance(): number {
        return this.distance;
    }

    getSpeed(): number {
        return this.speed;
    }
}

export class SnookrGameCommandSetTimer {
    constructor(private readonly time: number) {
    }

    getTime(): number {
        return this.time;
    }
}

export class SnookrGameCommandTick {
}

export class SnookrGameCommandRollback {
}
