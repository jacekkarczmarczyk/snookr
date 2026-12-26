import { ROBOT_DOTS, ROBOT_LINES } from '../drawing';

/** The head of a robot: Claude */
export const robotIcon = (size: number) => (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
        <path d={ROBOT_LINES} stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none" />
        <path d={ROBOT_DOTS} fill="currentColor" />
    </svg>
);
