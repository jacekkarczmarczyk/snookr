import { publicUrl } from '../publicUrl';

export class AudioClip {
    /**
     * Audio elements currently playing (of all clips), so that they can be stopped when the sound is muted.
     */
    private static readonly playing = new Set<HTMLAudioElement>();

    private readonly start: number;

    constructor(private readonly src: string, start = 0, private readonly length = 0) {
        this.start = start / 1000;
    }

    static stopAll(): void {
        AudioClip.playing.forEach(audio => audio.pause());
        AudioClip.playing.clear();
    }

    play(volume = 1): Promise<void> {
        let audio: HTMLAudioElement | null = document.createElement('audio');

        audio.src = publicUrl(this.src);
        audio.volume = volume;
        audio.currentTime = this.start;
        AudioClip.playing.add(audio);

        return new Promise<void>((resolve) => {
            void audio!.play();
            audio!.addEventListener('ended', () => {
                AudioClip.playing.delete(audio!);
                resolve();
            });
            if (this.length) {
                window.setTimeout(function () {
                    AudioClip.playing.delete(audio!);
                    audio!.pause();
                    resolve();
                    audio!.currentTime = 0;
                    audio = null;
                }, this.length);
            }
        });
    }
}
