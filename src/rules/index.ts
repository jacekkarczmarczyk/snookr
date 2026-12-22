/**
 * Rules of snooker and pool: what the game needs to judge the shots and lead the frame. The module does not depend
 * on the game: the balls, the shot and the table come in through the interfaces of the module.
 */
export * from './ball';
export * from './BallSet';
export * from './Shot';
export * from './ShotLog';
export * from './Ruleset';
export * from './rulesets';
export * from './touchingBall';
export * from './messages';
export * from './decider';
export type { SnookerBallOn } from './snooker/ballOn';
export * from './snooker/SnookerRuleset';
export * from './pool/pool';
export * from './pool/EightBallRuleset';
export * from './pool/RotationRuleset';
export * from './pool/PointsRuleset';
