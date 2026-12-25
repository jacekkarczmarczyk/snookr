import { defineComponent, inject, onBeforeUnmount, watch } from 'vue';
import type { PropType } from 'vue';
import type { GameState } from '../classes/SnookrController';
import { commentatorLevel } from '../classes/soundSettings';
import { CLAUDE_API, claudeView } from '../claude/claudeView';
import { silenceCommentary, speakCommentary } from '../claude/commentatorVoice';
import { getLocale } from '../texts/i18n';

/**
 * The voice of the commentator of the match (SNKR-83), and its drawing on the table at the words (SNKR-158); on, off
 * and its volume in the menu of the sound (SnookrUiSoundMenu). Silent without the API (main.ts provides it).
 */
export const SnookrUiCommentator = defineComponent({
    name: 'SnookrUiCommentator',
    props: {
        gameState: { type: Object as PropType<GameState>, required: true },
    },
    setup(props) {
        const api = inject(CLAUDE_API, null);
        const silent = (): boolean => props.gameState.muted || commentatorLevel() === 0 || !!props.gameState.trial;
        watch(() => api?.commentary()?.id, () => {
            const commentary = api?.commentary();
            if (commentary && !silent()) {
                speakCommentary(commentary.text, getLocale(), claudeView.voice, commentatorLevel(), {
                    at: character => api?.commentaryHeard(commentary, character),
                    ended: () => api?.commentaryEnded(commentary),
                });
            }
        });
        watch(silent, now => now && silenceCommentary());
        onBeforeUnmount(silenceCommentary);

        return () => null;
    },
});
