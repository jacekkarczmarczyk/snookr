/**
 * Drawing of the table, the balls and the cue, from plain data (no physics, no rules, nothing of the game): it
 * imports only its own files, so it can be published as a library.
 */
export { BallPainter, ENGLISH_RED, ENGLISH_YELLOW, FRONT_ORIENTATION, POOL_BALL_COLORS, POOL_WHITE, poolBallLook } from './BallPainter';
export type { BallLook, PoolBallSkin } from './BallPainter';
export type { BoundaryPoint, Moment, Pocket, PoolMarkings, TableGeometry, XY } from './geometry';
export { apply, axisAngle, IDENTITY, multiply, randomOrientation, roll, spin } from './orientation';
export type { Mat3 } from './orientation';
export { renderTableArtwork, TABLE_ARTWORK_CLOTH_RGB, TABLE_ARTWORK_MARGIN } from './tableArtwork';
export { CLASSIC_APPEARANCE, CLOTH_COLORS, CLOTH_RGB, LOOK_CLOTH, normalizeCloth, normalizeLook, TABLE_LOOKS } from './tableAppearance';
export type { ClothColor, TableAppearance, TableLook } from './tableAppearance';
export { renderTableLook } from './tableLooks';
export { penLeft, penMoves, penTime } from './penPainter';
export type { PenMark, PenShape } from './penPainter';
export { THOUGHT_LOOKS, thoughtTime } from './thoughtPainter';
export type { ThoughtLook, ThoughtMarks } from './thoughtPainter';
export { ROBOT_DOTS, ROBOT_LINES } from './waitPainter';
export { BALL_COLORS as SNOOKER_BALL_COLORS, TableRenderer } from './TableRenderer';
export type { BallAppearance, CallMarks, Cue, DrawnBall, Ghost, MovingBall, PlanMarks, SnookerBallColor } from './TableRenderer';
