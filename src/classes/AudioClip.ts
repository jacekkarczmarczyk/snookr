export class AudioClip {
    private readonly start: number;

    constructor(private readonly src: string, start = 0, private readonly length = 0) {
        this.start = start / 1000;
    }

    play(volume = 1): Promise<void> {
        let audio: HTMLAudioElement | null = document.createElement('audio');

        audio.src = this.src;
        audio.volume = volume;
        audio.currentTime = this.start;

        return new Promise<void>((resolve) => {
            void audio!.play();
            audio!.addEventListener('ended', () => resolve());
            if (this.length) {
                window.setTimeout(function () {
                    audio!.pause();
                    resolve();
                    audio!.currentTime = 0;
                    audio = null;
                }, this.length);
            }
        });
    }
}
