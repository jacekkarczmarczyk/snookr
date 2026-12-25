import { ref } from 'vue';
import * as claude from './claude';
import * as common from './common';
import * as desktop from './desktop';
import * as match from './match';
import * as physics from './physics';
import * as replay from './replay';
import * as rules from './rules';
import * as training from './training';
import * as welcome from './welcome';
import type { Texts } from './Texts';

/*
 * The language of the game: chosen on the welcome screen and remembered; at first Polish when the browser is in
 * Polish, otherwise English. The texts are read when the view is rendered, so the view follows the change.
 */

export const LOCALES = ['pl', 'en'] as const;
export type Locale = typeof LOCALES[number];
/** Each language in its own words */
export const LOCALE_NAMES: Record<Locale, string> = { pl: 'Polski', en: 'English' };

const textsIn = (of: Locale): Texts => ({
    ui: { ...common[of], ...welcome[of], ...match[of], ...physics[of], ...claude[of], ...desktop[of], ...replay[of], ...training[of] },
    rules: rules[of],
});
const TEXTS: Record<Locale, Texts> = { pl: textsIn('pl'), en: textsIn('en') };
const STORAGE_KEY = 'snookr.locale';

function isLocale(value: unknown): value is Locale {
    return LOCALES.includes(value as Locale);
}

function loadLocale(): Locale {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (isLocale(saved)) {
            return saved;
        }
    } catch {
        // storage not available (e.g. private mode)
    }
    try {
        return navigator.language.toLowerCase().startsWith('pl') ? 'pl' : 'en';
    } catch {
        return 'en';
    }
}

const locale = ref<Locale>(loadLocale());

export function getLocale(): Locale {
    return locale.value;
}

export function setLocale(value: Locale): void {
    locale.value = value;
    try {
        localStorage.setItem(STORAGE_KEY, value);
    } catch {
        // storage not available - the language is kept only for this page load
    }
}

/**
 * The texts of the language, or of the current one.
 */
export function texts(of: Locale = locale.value): Texts {
    return TEXTS[of];
}
