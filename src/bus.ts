// Replacement for vue-bus (Vue 3 has no $on/$emit on instances)

export interface TableViewMountedEvent {
    gameId: number;
    containerElement: HTMLElement;
    canvasElement: HTMLCanvasElement;
    backgroundImageElement: HTMLImageElement;
    cueElement: HTMLImageElement;
}

interface BusEvents {
    'snookrEvent.tableViewMounted': TableViewMountedEvent;
}

type Handler<T> = (payload: T) => void;

const handlers: Partial<Record<keyof BusEvents, Handler<unknown>[]>> = {};

export const bus = {
    on<K extends keyof BusEvents>(eventName: K, handler: Handler<BusEvents[K]>): void {
        const eventHandlers: Handler<unknown>[] = handlers[eventName] ?? [];
        eventHandlers.push(handler as Handler<unknown>);
        handlers[eventName] = eventHandlers;
    },

    emit<K extends keyof BusEvents>(eventName: K, payload: BusEvents[K]): void {
        handlers[eventName]?.forEach(handler => handler(payload));
    },
};
