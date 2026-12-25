import { AudioClip } from './AudioClip';

const MUTED_STORAGE_KEY = 'snookr.muted';

export class AudioPlayer {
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
        disappointment: new AudioClip('audio/disappointment.mp3', 600),
        cueHitsBall: new AudioClip('audio/ball.mp3', 2400, 300),
        ballHitsBall: new AudioClip('audio/ball.mp3', 2950, 300),
        ballHitsPocket: new AudioClip('audio/ball.mp3', 3300, 300),
    };

    private muted = AudioPlayer.loadMuted();
    private backgroundLoop = 0;
    /** For the sounds made by the game itself; from the first of them on */
    private context: AudioContext | null = null;

    /** The reactions of the crowd: the applause, the groan (their own volume, SNKR-83) */
    private crowdClips(): AudioClip[] {
        return [...this.clips.applause, this.clips.disappointment];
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

    /** @param loud for a double or a kick: two of the recordings together, each louder */
    playApplause(loud = false): void {
        const { applause } = this.clips;
        const first = Math.floor(Math.random() * applause.length);
        this.play(applause[first], loud ? 0.25 : 0.15);
        if (loud) {
            this.play(applause[(first + 1 + Math.floor(Math.random() * (applause.length - 1))) % applause.length], 0.25);
        }
    }

    playDisappointment(): void {
        this.play(this.clips.disappointment, 0.1);
    }

    /**
     * The shot clock (SNKR-227): a signal with 10 seconds left, lighter ones every second of the last five, a longer one
     * for the last second.
     */
    playClockSignal(seconds: number): void {
        if (this.muted || typeof AudioContext === 'undefined') {
            return;
        }
        if (seconds > 5) {
            this.beep(880, 0.18, 0.2);
        } else if (seconds > 1) {
            this.beep(880, 0.09, 0.09);
        } else {
            this.beep(1175, 0.7, 0.2);
        }
    }

    /** @param length in seconds */
    private beep(frequency: number, length: number, volume: number): void {
        this.context ??= new AudioContext();
        const { context } = this;
        // it waits for the first click on the page
        void context.resume();
        const tone = context.createOscillator();
        const loudness = context.createGain();
        const start = context.currentTime;
        tone.frequency.value = frequency;
        // no click at the start and the end
        loudness.gain.setValueAtTime(0, start);
        loudness.gain.linearRampToValueAtTime(volume, start + 0.01);
        loudness.gain.setValueAtTime(volume, start + length - 0.03);
        loudness.gain.linearRampToValueAtTime(0, start + length);
        tone.connect(loudness).connect(context.destination);
        tone.start(start);
        tone.stop(start + length);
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
