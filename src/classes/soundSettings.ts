import { reactive, watch } from 'vue';

/**
 * The sound of the crowd (the murmur of the hall, the applause, the groan) and of the commentator (SNKR-83), each on
 * or off and with its volume 0 – 1, under the sound of the game (muted turns everything off). Remembered in
 * localStorage.
 */
export interface SoundSettings {
    crowd: boolean;
    crowdVolume: number;
    commentator: boolean;
    commentatorVolume: number;
}

export const SOUND_STORAGE_KEY = 'snookr.sound';

const DEFAULTS: SoundSettings = { crowd: true, crowdVolume: 1, commentator: true, commentatorVolume: 1 };

/**
 * The settings remembered, the defaults for what is missing or not valid.
 *
 * @param storage the storage to read (localStorage when omitted)
 */
export function loadSoundSettings(storage?: Pick<Storage, 'getItem'>): SoundSettings {
    try {
        const saved: unknown = JSON.parse((storage ?? localStorage).getItem(SOUND_STORAGE_KEY) ?? '{}');
        const value = (typeof saved === 'object' && saved !== null ? saved : {}) as Partial<Record<keyof SoundSettings, unknown>>;
        const flag = (key: 'crowd' | 'commentator') => typeof value[key] === 'boolean' ? value[key] : DEFAULTS[key];
        const volume = (key: 'crowdVolume' | 'commentatorVolume') => {
            const number = value[key];
            return typeof number === 'number' && number >= 0 && number <= 1 ? number : DEFAULTS[key];
        };
        return { crowd: flag('crowd'), crowdVolume: volume('crowdVolume'), commentator: flag('commentator'), commentatorVolume: volume('commentatorVolume') };
    } catch {
        return { ...DEFAULTS };
    }
}

export const soundSettings: SoundSettings = reactive(loadSoundSettings());

watch(soundSettings, value => {
    try {
        localStorage.setItem(SOUND_STORAGE_KEY, JSON.stringify(value));
    } catch {
        // storage not available - the settings are kept only for this page load
    }
});

/** How loud the crowd is now, 0 – 1 (0: off) */
export function crowdLevel(settings: SoundSettings = soundSettings): number {
    return settings.crowd ? settings.crowdVolume : 0;
}

/** How loud the commentator is now, 0 – 1 (0: off) */
export function commentatorLevel(settings: SoundSettings = soundSettings): number {
    return settings.commentator ? settings.commentatorVolume : 0;
}
