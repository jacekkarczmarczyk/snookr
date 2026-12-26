/** Where the mouse was pressed last: there is only one, also when a dialog is rendered anew before it is let go */
let pressedOn: EventTarget | null = null;

/**
 * The listeners of a <dialog> closed by a click on its backdrop (the dialog itself, outside of its panel). A press that began in
 * the panel and only ended outside (a field made larger, a slider, words selected) is no such click.
 */
export function closeOnBackdrop(close: () => void): { onMousedown(event: MouseEvent): void; onClick(event: MouseEvent): void } {
    return {
        onMousedown: ({ target }) => {
            pressedOn = target;
        },
        onClick: ({ target, currentTarget }) => {
            if (target === currentTarget && pressedOn === target) {
                close();
            }
        },
    };
}
