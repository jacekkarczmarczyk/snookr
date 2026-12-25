import type { InjectionKey } from 'vue';
import type { PlayerApi } from './PlayerApi';

/** The API of the player, for the interface; not provided when Claude cannot be connected with the page (findConnection) */
export const CLAUDE_API: InjectionKey<PlayerApi> = Symbol('claudeApi');
