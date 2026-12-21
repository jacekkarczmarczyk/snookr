import type { SnookrHistoryEntry } from './SnookrHistoryEntry';

export class SnookrHistory {
    private history: SnookrHistoryEntry[] = [];

    push(entry: SnookrHistoryEntry): this {
        this.history.push(entry);
        return this;
    }

    pop(): SnookrHistoryEntry | undefined {
        return this.history.pop();
    }

    last(): SnookrHistoryEntry | undefined {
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
