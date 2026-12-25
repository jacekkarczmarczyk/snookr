import { defineComponent, inject, onBeforeUnmount, watch } from 'vue';
import type { PropType } from 'vue';
import type { GameState } from '../match/gameState';
import { commentatorLevel } from '../sound/soundSettings';
import { CLAUDE_API } from '../claude/claudeView';
import { voicesFor } from '../commentary/commentatorSettings';
import { silenceCommentary, speakCommentary } from '../commentary/commentatorVoice';

/**
 * The voice of the commentators of the match (SNKR-83), and its drawing on the table at the words (SNKR-158); on, off
 * and its volume in the menu of the sound (SoundMenu). Silent without the API (main.ts provides it).
 */
export const CommentatorVoice = defineComponent({
    name: 'CommentatorVoice',
    props: {
        gameState: { type: Object as PropType<GameState>, required: true },
    },
    setup(props) {
        const api = inject(CLAUDE_API, null);
        const silent = (): boolean => props.gameState.muted || commentatorLevel() === 0 || props.gameState.trial === 'free' || props.gameState.trial === 'shown';
        watch(() => api?.commentary()?.id, () => {
            const commentary = api?.commentary();
            if (commentary && !silent()) {
                speakCommentary(commentary.text, voicesFor(commentary.by ?? []), commentary.turns, commentatorLevel(), {
                    at: character => api?.commentaryHeard(commentary, character),
                    ended: () => api?.commentaryEnded(commentary),
                });
            }
        });
        watch(silent, now => {
            if (now) {
                silenceCommentary();
                api?.commentarySilenced();
            }
        });
        onBeforeUnmount(silenceCommentary);

        return () => null;
    },
});
