/**
 * Address of a file from public/ (e.g. "audio/ball.mp3"), independent of the page address (/game/snooker/regular).
 */
export function publicUrl(path: string): string {
    return import.meta.env.BASE_URL + path;
}
