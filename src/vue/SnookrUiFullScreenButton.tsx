import { defineComponent } from 'vue';
import { texts } from '../texts/i18n';
import { fullScreen, toggleFullScreen } from './fullScreen';
import { SnookrUiRoundButton } from './SnookrUiRoundButton';

/** The game over the whole screen and back (SNKR-188); nothing where it cannot be done */
export const SnookrUiFullScreenButton = defineComponent({
    name: 'SnookrUiFullScreenButton',
    setup() {
        return () => {
            const words = texts().ui.fullScreen;
            return fullScreen.available && (
                <SnookrUiRoundButton title={fullScreen.on ? words.leave : words.enter} onClick={() => void toggleFullScreen()}>
                    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                        <path
                            d={fullScreen.on ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'}
                            stroke="currentColor"
                            stroke-width="2"
                            stroke-linecap="round"
                            stroke-linejoin="round"
                            fill="none"
                        />
                    </svg>
                </SnookrUiRoundButton>
            );
        };
    },
});
