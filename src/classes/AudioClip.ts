import { publicUrl } from '../publicUrl';

export class AudioClip {
    /**
     * Audio elements currently playing (of all clips), so that they can be stopped when the sound is muted.
     */
    private static readonly playing = new Set<HTMLAudioElement>();

    private readonly start: number;
    /** The elements of this clip playing now, with the volume each was asked to play at */
    private readonly own = new Map<HTMLAudioElement, number>();
    /** How much of the asked volume is heard, 0 – 1 (the volume of its kind of sound) */
    private scale = 1;

    constructor(private readonly src: string, start = 0, private readonly length = 0) {
        this.start = start / 1000;
        AudioClip.all.add(this);
    }

    private static readonly all = new Set<AudioClip>();

    static stopAll(): void {
        AudioClip.playing.forEach(audio => audio.pause());
        AudioClip.playing.clear();
        AudioClip.all.forEach(clip => clip.own.clear());
    }

    /** The volume of its kind of sound, 0 – 1: at once also for the clip playing now */
    setScale(scale: number): void {
        this.scale = scale;
        this.own.forEach((volume, audio) => audio.volume = volume * scale);
    }

    play(volume = 1): Promise<void> {
        let audio: HTMLAudioElement | null = document.createElement('audio');

        audio.src = publicUrl(this.src);
        audio.volume = volume * this.scale;
        audio.currentTime = this.start;
        AudioClip.playing.add(audio);
        this.own.set(audio, volume);

        return new Promise<void>((resolve) => {
            // paused before it started (its length, the sound muted) or not allowed yet: nothing to tell
            audio!.play().catch((error: unknown) => {
                if (!(error instanceof DOMException && (error.name === 'AbortError' || error.name === 'NotAllowedError'))) {
                    throw error;
                }
            });
            audio!.addEventListener('ended', () => {
                AudioClip.playing.delete(audio!);
                this.own.delete(audio!);
                resolve();
            });
            if (this.length) {
                window.setTimeout(() => {
                    AudioClip.playing.delete(audio!);
                    this.own.delete(audio!);
                    audio!.pause();
                    resolve();
                    audio!.currentTime = 0;
                    audio = null;
                }, this.length);
            }
        });
    }
}
