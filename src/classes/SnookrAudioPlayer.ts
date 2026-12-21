import { AudioClip } from './AudioClip';

export class SnookrAudioPlayer {
    private readonly clips = {
        applause: [
            new AudioClip('audio/new/a1.mp3'),
            new AudioClip('audio/new/a2.mp3'),
            new AudioClip('audio/new/a3.mp3'),
            new AudioClip('audio/new/a4.mp3'),
            new AudioClip('audio/new/a5.mp3'),
            new AudioClip('audio/new/a6.mp3'),
            new AudioClip('audio/new/a7.mp3'),
            new AudioClip('audio/new/a8.mp3'),
        ],
        background: new AudioClip('audio/new/background.mp3'),
        disappointment: new AudioClip('audio/disappointment.mp3', 600),
        cueHitsBall: new AudioClip('audio/ball.mp3', 2400, 300),
        ballHitsBall: new AudioClip('audio/ball.mp3', 2950, 300),
        ballHitsPocket: new AudioClip('audio/ball.mp3', 3300, 300),
    };

    playBackgroundSilence(): void {
        void this.clips.background.play(0.4).then(() => this.playBackgroundSilence());
    }

    playApplause(): void {
        const applauseAudioClips = this.clips.applause;
        void applauseAudioClips[Math.floor(Math.random() * applauseAudioClips.length)].play(0.15);
    }

    playDisappointment(): void {
        void this.clips.disappointment.play(0.1);
    }

    playCueHitsBall(shotPower: number): void {
        void this.clips.cueHitsBall.play(Math.min(1, shotPower / 2));
    }

    playBallHitsBall(ballHitsBallPower: number): void {
        void this.clips.ballHitsBall.play(Math.min(1, ballHitsBallPower / 5));
    }

    playBallHitsPocket(): void {
        void this.clips.ballHitsPocket.play();
    }
}
