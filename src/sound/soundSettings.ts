import { isTauri } from '@tauri-apps/api/core';
import { reactive, watch } from 'vue';

/**
 * The murmur of the hall played all the time (SNKR-131), the reactions of the crowd (the applause, the groan) and the
 * commentator (SNKR-83), each on or off and with its volume 0 – 1, under the sound of the game (muted turns everything
 * off). Remembered in localStorage.
 */
export interface SoundSettings {
    murmur: boolean;
    murmurVolume: number;
    crowd: boolean;
    crowdVolume: number;
    commentator: boolean;
    commentatorVolume: number;
}

export const SOUND_STORAGE_KEY = 'snookr.sound';

/** In the app the commentator is a session of Claude the game starts by itself, so it waits to be turned on */
const DEFAULTS: SoundSettings = { murmur: true, murmurVolume: 1, crowd: true, crowdVolume: 1, commentator: !isTauri(), commentatorVolume: 1 };

/**
 * The settings remembered, the defaults for what is missing or not valid.
 *
 * @param storage the storage to read (localStorage when omitted)
 */
export function loadSoundSettings(storage?: Pick<Storage, 'getItem'>): SoundSettings {
    try {
        const saved: unknown = JSON.parse((storage ?? localStorage).getItem(SOUND_STORAGE_KEY) ?? '{}');
        const value = (typeof saved === 'object' && saved !== null ? saved : {}) as Partial<Record<keyof SoundSettings, unknown>>;
        const flag = (key: 'murmur' | 'crowd' | 'commentator', missing = DEFAULTS[key]) => typeof value[key] === 'boolean' ? value[key] : missing;
        const volume = (key: 'murmurVolume' | 'crowdVolume' | 'commentatorVolume', missing = DEFAULTS[key]) => {
            const number = value[key];
            return typeof number === 'number' && number >= 0 && number <= 1 ? number : missing;
        };
        const [crowd, crowdVolume] = [flag('crowd'), volume('crowdVolume')];
        return {
            // settings from before the murmur had its own: as the crowd was set
            murmur: flag('murmur', crowd),
            murmurVolume: volume('murmurVolume', crowdVolume),
            crowd,
            crowdVolume,
            commentator: flag('commentator'),
            commentatorVolume: volume('commentatorVolume'),
        };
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

/** How loud the murmur of the hall is now, 0 – 1 (0: off); only in a game, not on the welcome screen (SNKR-148) */
export function murmurLevel(inGame: boolean, settings: SoundSettings = soundSettings): number {
    return inGame && settings.murmur ? settings.murmurVolume : 0;
}

/** How loud the reactions of the crowd are now, 0 – 1 (0: off) */
export function crowdLevel(settings: SoundSettings = soundSettings): number {
    return settings.crowd ? settings.crowdVolume : 0;
}

/** How loud the commentator is now, 0 – 1 (0: off) */
export function commentatorLevel(settings: SoundSettings = soundSettings): number {
    return settings.commentator ? settings.commentatorVolume : 0;
}
