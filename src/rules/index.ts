/**
 * Rules of snooker and pool: what the game needs to judge the shots and lead the frame. The module does not depend
 * on the game: the balls, the shot and the table come in through the interfaces of the module. The helpers of the
 * tests are a separate entry point: testing.ts.
 */

// the balls and the shot, as the rules see them
export type { Ball, BallCollection, BallColor, BallType, Position } from './ball';
export { ShotRecorder } from './Shot';
export type { ReadonlyShotLog, Shot, ShotCall, ShotFrame } from './Shot';
export type { BallReach, ShotEvent, ShotLog } from './ShotLog';
export { BallSet } from './BallSet';
export { getPushedBall, getTouchingBalls } from './touchingBall';

// the rules of a game
export type { CallOptions, CueBallZone, FrameState, NotesPhase, Ruleset, RulesContext, ShotChoice, ShotClock, ShotJudgment, ShotOutcome } from './Ruleset';

// what the rules tell the players, as data
export type { BallOn, BoardNote, BreakShortfall, ChoiceOption, Foul, MissCount, RulesMessage } from './messages';
export { messageDecider } from './decider';

// snooker
export { SNOOKER, SNOOKER_SHOOTOUT, SNOOKER_SIX_REDS, SnookerRuleset } from './snooker/SnookerRuleset';
export type { BlueDecider, SnookerOptions, SnookerState } from './snooker/SnookerRuleset';
export type { SnookerBallOn } from './snooker/ballOn';
export { isSnookered } from './snooker/snookered';

// pool
export type { PoolEnvironment, PoolGroup, PoolTableInfo } from './pool/pool';
export { ENGLISH_EIGHT_BALL, EightBallRuleset, EASY_BREAK_HEYBALL, IHPA_HEYBALL, WEPF_EIGHT_BALL, WPA_EIGHT_BALL } from './pool/EightBallRuleset';
export type { EightBallOptions, EightBallState } from './pool/EightBallRuleset';
export { BREAK_BOX_NINE_BALL, BREAK_BOX_TEN_BALL, RotationRuleset, TEN_BALL_EARLY_TEN, WPA_NINE_BALL, WPA_TEN_BALL } from './pool/RotationRuleset';
export type { RotationOptions, RotationState } from './pool/RotationRuleset';
export { BANK_POOL_FULL, BANK_POOL_SHORT, ONE_POCKET, PointsRuleset, straightPool } from './pool/PointsRuleset';
export type { PointsOptions, PointsState } from './pool/PointsRuleset';
