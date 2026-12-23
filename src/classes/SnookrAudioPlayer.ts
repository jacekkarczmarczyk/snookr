import { AudioClip } from './AudioClip';

const MUTED_STORAGE_KEY = 'snookr.muted';

export class SnookrAudioPlayer {
    private readonly clips = {
        // each from just before its clapping starts (SNKR-105): before it the clips have 1 – 2.7 s of the murmur of
        // the hall (about -37 dB), barely heard at the volume of the applause, so the applause came late
        applause: [
            new AudioClip('audio/new/a1.mp3', 1950),
            new AudioClip('audio/new/a2.mp3', 1400),
            new AudioClip('audio/new/a3.mp3', 2650),
            new AudioClip('audio/new/a4.mp3', 2250),
            new AudioClip('audio/new/a5.mp3', 1800),
            new AudioClip('audio/new/a6.mp3', 900),
            new AudioClip('audio/new/a7.mp3', 1450),
            new AudioClip('audio/new/a8.mp3', 950),
        ],
        background: new AudioClip('audio/new/background.mp3'),
        // the "ooh" of the crowd (SNKR-120), each with the volume that makes it as loud as the first one
        disappointment: [
            { clip: new AudioClip('audio/disappointment.mp3', 600), volume: 0.1 },
            { clip: new AudioClip('audio/new/roni2.mp3', 2200, 1900), volume: 0.1 },
            { clip: new AudioClip('audio/new/roni2.mp3', 6100, 1150), volume: 0.14 },
            { clip: new AudioClip('audio/new/u1.mp3', 2050, 1050), volume: 0.4 },
        ],
        cueHitsBall: new AudioClip('audio/ball.mp3', 2400, 300),
        ballHitsBall: new AudioClip('audio/ball.mp3', 2950, 300),
        ballHitsPocket: new AudioClip('audio/ball.mp3', 3300, 300),
    };

    private muted = SnookrAudioPlayer.loadMuted();
    private backgroundLoop = 0;

    /** The reactions of the crowd: the applause, the groan (their own volume, SNKR-83) */
    private crowdClips(): AudioClip[] {
        return [...this.clips.applause, ...this.clips.disappointment.map(({ clip }) => clip)];
    }

    /** The volume of the reactions of the crowd, 0 – 1 (0: not heard); at once also for the sound playing now */
    setCrowdVolume(volume: number): void {
        this.crowdClips().forEach(clip => clip.setScale(volume));
    }

    /** The volume of the murmur of the hall played all the time, 0 – 1 (SNKR-131) */
    setMurmurVolume(volume: number): void {
        this.clips.background.setScale(volume);
    }

    /**
     * Sound is muted unless the user turned it on (the setting is remembered in localStorage).
     */
    private static loadMuted(): boolean {
        try {
            return localStorage.getItem(MUTED_STORAGE_KEY) !== 'false';
        } catch {
            return true;
        }
    }

    isMuted(): boolean {
        return this.muted;
    }

    setMuted(muted: boolean): void {
        if (muted === this.muted) {
            return;
        }
        this.muted = muted;
        try {
            localStorage.setItem(MUTED_STORAGE_KEY, String(muted));
        } catch {
            // storage not available (e.g. private mode) - the setting is kept only for this page load
        }
        if (muted) {
            this.backgroundLoop++;
            AudioClip.stopAll();
        } else {
            this.playBackgroundSilence();
        }
    }

    playBackgroundSilence(): void {
        if (this.muted) {
            return;
        }
        // A new loop id stops the previous loop (it could still resolve after mute + unmute)
        const loop = ++this.backgroundLoop;
        const playNext = (): void => {
            if (loop === this.backgroundLoop && !this.muted) {
                void this.clips.background.play(0.4).then(playNext);
            }
        };
        playNext();
    }

    private play(clip: AudioClip, volume?: number): void {
        if (!this.muted) {
            void clip.play(volume);
        }
    }

    playApplause(): void {
        const applauseAudioClips = this.clips.applause;
        this.play(applauseAudioClips[Math.floor(Math.random() * applauseAudioClips.length)], 0.15);
    }

    playDisappointment(): void {
        const clips = this.clips.disappointment;
        const { clip, volume } = clips[Math.floor(Math.random() * clips.length)];
        this.play(clip, volume);
    }

    playCueHitsBall(shotPower: number): void {
        this.play(this.clips.cueHitsBall, Math.min(1, shotPower / 2));
    }

    playBallHitsBall(ballHitsBallPower: number): void {
        this.play(this.clips.ballHitsBall, Math.min(1, ballHitsBallPower / 5));
    }

    playBallHitsPocket(): void {
        this.play(this.clips.ballHitsPocket);
    }
}
