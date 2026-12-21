type EventHandler = (eventData: unknown) => void;

export class SnookrEventListener {
    private readonly handlers: Record<string, EventHandler[]> = {};

    on(eventName: string, eventHandler: EventHandler): this {
        if (!this.handlers[eventName]) {
            this.handlers[eventName] = [];
        }
        this.handlers[eventName].push(eventHandler);
        return this;
    }

    trigger(eventName: string, eventData: unknown): this {
        if (!this.handlers[eventName]) {
            return this;
        }

        this.handlers[eventName].forEach(handler => handler.call(null, eventData));
        return this;
    }
}
