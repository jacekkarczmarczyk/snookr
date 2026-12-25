import { offersOf } from '../../../scripts/claudeOffers.mjs';
import type { ApiState } from '../../api/types';
import { snookerOffers } from './snookerOffers';

/** The search for the shots off the thread of the page: it takes long enough to stop the balls and the cue */
self.onmessage = ({ data }: MessageEvent<{ id: number; state: ApiState; player: number }>) => {
    const { id, state, player } = data;
    self.postMessage({ id, offers: state.table?.pool ? offersOf(state, player) : snookerOffers(state, player) });
};
