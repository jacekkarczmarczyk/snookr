import { offersOf } from '../../../scripts/claudeOffers.mjs';
import type { ApiState } from '../types';

/** The search for the shots off the thread of the page: it takes long enough to stop the balls and the cue */
self.onmessage = ({ data }: MessageEvent<{ id: number; state: ApiState; player: number }>) => {
    self.postMessage({ id: data.id, offers: offersOf(data.state, data.player) });
};
