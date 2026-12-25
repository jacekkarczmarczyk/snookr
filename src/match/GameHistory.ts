import type { GameHistoryEntry } from './GameHistoryEntry';

export class GameHistory {
    private history: GameHistoryEntry[] = [];

    push(entry: GameHistoryEntry): this {
        this.history.push(entry);
        return this;
    }

    pop(): GameHistoryEntry | undefined {
        return this.history.pop();
    }

    last(): GameHistoryEntry | undefined {
        return this.history[this.history.length - 1];
    }

    clear(): this {
        this.history = [];
        return this;
    }

    count(): number {
        return this.history.length;
    }
}
