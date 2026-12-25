import type { ClaudeTexts } from './claude';
import type { CommonTexts } from './common';
import type { DesktopTexts } from './desktop';
import type { MatchTexts } from './match';
import type { PhysicsTexts } from './physics';
import type { ReplayTexts } from './replay';
import type { TrainingTexts } from './training';
import type { WelcomeTexts } from './welcome';
import type { RulesWords } from './rules';

/**
 * The texts of one language: the interface of the game and the words of the rules (rulesTexts.ts puts them
 * together into the messages). Each part of the game has a file with its own: the type, Polish and English.
 */
export interface Texts {
    ui: UiTexts;
    rules: RulesWords;
}

export type UiTexts = CommonTexts & WelcomeTexts & MatchTexts & PhysicsTexts & ClaudeTexts & DesktopTexts & ReplayTexts & TrainingTexts;
