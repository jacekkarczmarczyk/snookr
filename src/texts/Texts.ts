import type { PoolBallSkin } from '../drawing';
import type { PhysicsPresetId, TestShotId } from '../classes/physicsPresets';
import type { PoolTableSize } from '../classes/snookrPoolTable';
import type { PhysicsTuning } from '../classes/snookrRealPhysics';
import type { BallColor, BoardNote, ChoiceOption, CueBallZone, PoolGroup } from '../rules';
import type { Discipline } from '../classes/snookrGames';

/**
 * The texts of one language: the interface of the game and the words of the rules (rulesTexts.ts puts them
 * together into the messages).
 */
export interface Texts {
    ui: UiTexts;
    rules: RulesWords;
}

export interface UiTexts {
    /** Label of the language switch */
    language: string;
    /** The × of the dialogs */
    close: string;
    disciplines: Record<Discipline, string>;
    /** Under the logo */
    tagline: string;
    playerName: string;
    defaultPlayerNames: readonly [string, string];
    /** The games by id (snookrGames.ts) */
    games: Record<string, { name: string; description: string }>;
    reds(count: number): string;
    /** The snooker tables (snookrTableSize.ts) */
    tables: Record<string, string>;
    poolTables: Record<PoolTableSize, string>;
    /** The variants of the rules of the pool games, by "game.variant" (snookrPoolGames.ts) */
    variants: Record<string, string>;
    noClock: string;
    clock(seconds: number): string;
    /** Who breaks the next frame (SNKR-75) */
    breaks: Record<'alternate' | 'winner', string>;
    /** The dialog after Play: the names of the choices, the buttons */
    start: { reds: string; rules: string; breakBox: string; threeBalls: string; onSpot: string; yes: string; no: string; clock: string; table: string; breaks: string; look: string; cloth: string; play: string; back: string; groups: Record<'rules' | 'table', string> };
    /** The looks of the table and the colours of the cloth (SNKR-30) */
    tableLooks: Record<'classic' | 'pro' | 'oak' | 'steel' | 'walnut', string>;
    cloths: Record<'green' | 'blue' | 'electric' | 'burgundy', string>;
    /** The accuracy of the hand of a human (SNKR-36): on the list under the name, its short form in the badge, what it does */
    accuracy: Record<'levels' | 'short' | 'hints', Record<'exact' | 'pro' | 'club' | 'amateur', string>>;
    raceTo: string;
    play: string;
    soon: string;

    /** The break of the player at the table */
    breakScore: string;
    shotTime: string;
    extension: string;
    pushOut: string;
    safety: string;
    pocketChosen: string;
    choosePocket: string;
    choosePocketHint: string;
    called(ball: string): string;
    calledRails(count: number): string;
    calledPocket: string;
    callShot: string;
    nominateBall: string;
    callHintRails: string;
    callHintPocket: string;
    callHintBall: string;
    /** The menu of the sound: the game on or off, the murmur, the crowd and the commentator each with its volume */
    sound: { title: string; all: string; murmur: string; crowd: string; commentator: string; voice: string };
    /** The settings of the game: how Claude shows what it thinks about, its plan on the table (SNKR-164), what is seen while a commentator draws (SNKR-158) */
    settings: { title: string; thinking: string; thinkingLooks: Record<'ghosts' | 'lines' | 'streaks' | 'direction' | 'off', string>; plan: string; aiming: string; aimingHeld: string; commentary: string; commentaryViews: Record<'both' | 'commentator' | 'thinking', string> };
    /** The physics of the table (SNKR-190): the ready sets, the values with what they do, the test shots with what to look at */
    physics: {
        title: string; open: string; own: string; values: string;
        presets: Record<PhysicsPresetId, { name: string; about: string }>;
        knobs: Record<keyof PhysicsTuning, { label: string; hint: string }>;
        shots: string; tests: Record<TestShotId, { name: string; look: string }>;
        trial: string; claude: string; replay: string;
    };
    /** The settings of the desktop app (SNKR-183) */
    appSettings: {
        title: string; checking: string; chooseProgram: string; findProgram: string; check: string; playerModel(player: number): string; olderModels: string; modelsNote: string;
        replays: string; chooseFolder: string; usualFolder: string; showFolder: string; saveReplays: string;
        problems: { notInstalled: string; noFile(path: string): string; notClaude(path: string): string };
    };
    /** Claude held back from its next move (SNKR-153): the button, the card over the table */
    holdClaude: { hold: string; release: string; title: string; note: string };
    concedeFrame: string;
    /** The button of the whole screen (SNKR-188) */
    fullScreen: { enter: string; leave: string };
    menu: string;
    wins(player: string): string;

    undoTitle: string;
    undoDescription: string;
    undo: string;
    playOn: string;
    leaveTitle: string;
    leaveDescription: string;
    backToMenu: string;
    concedeTitle(player: string): string;
    concedeDescription(opponent: string): string;
    continue: string;
    /** Under a question Claude answers */
    waitingFor(player: string): string;

    /** The end of a frame (SNKR-90): the title, who breaks the next one */
    frameWon(player: string, frame: number): string;
    breaksNext(player: string): string;
    /** The same match once more, on the result of the match (SNKR-97) */
    playAgain: string;
    /** The statistics of a frame and of the match (SNKR-91) */
    stats: {
        title: string;
        points: string;
        highestBreak: string;
        bestRun: string;
        balls: string;
        potSuccess: string;
        visits: string;
        fouls: string;
        shots: string;
        duration(time: string): string;
    };

    /** Claude playing (src/claude) */
    claude: {
        levels: Record<'amateur' | 'club' | 'pro' | 'master' | 'efren', string>;
        /** What the level means, under its name in the list of the welcome screen */
        levelHints: Record<'amateur' | 'club' | 'pro' | 'master' | 'efren', string>;
        /** The short name of the level, in the chip under the name of the player */
        levelShort: Record<'amateur' | 'club' | 'pro' | 'master' | 'efren', string>;
        /** The traits of a player one by one (SNKR-142): the way there from the list of the levels, the dialog */
        traits: {
            customize: string;
            customizeHint: string;
            title: string;
            /** Instead of the name of the level */
            own: string;
            names: Record<'accuracy' | 'touch' | 'eye' | 'head' | 'courage', string>;
            hints: Record<'accuracy' | 'touch' | 'eye' | 'head' | 'courage', string>;
            /** What the trait gives on the table, under the slider while it is held: lines, the numbers in them in gold */
            meanings: {
                /** Potted of 100: a straight pot from nearby, a long cut */
                accuracy(easy: number, long: number): string[];
                /** How far from its place the cue ball stops (cm), the straight pot played very hard */
                touch(off: number, hard: number): string[];
                eye(bank: number): string[];
                /** The balls planned; the shots the player sees go by the level with the nearest head (LEVELS of scripts/claudeRoutes.mjs) */
                head(depth: number, sees: 'amateur' | 'club' | 'pro' | 'master' | 'efren'): string[];
                courage(value: number): string[];
            };
            done: string;
        };
        /** The switch of the welcome screen: who plays now, and what a click makes of it */
        humanPlays: string;
        claudePlays: string;
        /** The default name of Claude; numbered when Claude plays against Claude */
        name(number: number | null): string;
        /** Who speaks the commentary of the match (SNKR-83) */
        commentator: string;
        /** The card of Claude not connected (SNKR-102): the title with the names of the players of Claude */
        notConnected(names: readonly string[]): string;
        /** Where to paste the words of the card */
        connectHint: string;
        withCommentary: string;
        withoutCommentary: string;
        /** The words for the session of Claude Code that plays: the port of the game, the players to play for */
        connectPrompt(port: number, players: readonly { number: number; name: string; level: string }[]): string;
        /** Where to paste the words of the commentator, and the words: another session (SNKR-158) */
        commentatorHint: string;
        commentatorPrompt(port: number): string;
        copy: string;
        copied: string;
        hide: string;
        /** The game runs Claude by itself and something is wrong with it: the button that tries again */
        retry: string;
        /** The clocks wait for Claude */
        clocksWait: string;
        /** The chip of the level when no session plays for the player */
        away: string;
        /** The dialog before the match: the match waits for Claude to connect */
        connectTitle: string;
        waitingForClaude(names: readonly string[]): string;
        cancel: string;
        /** Starts the match without waiting for Claude */
        playNow: string;
    };

    /** A record played again (SNKR-61, the dev build): Ctrl+O opens the file */
    /** The updates of the app (SNKR-186) */
    updates: {
        newer(version: string): string; yours(version: string): string; install: string; installing: string; read: string; hide: string; news(version: string): string;
        check: string; checkNow: string; checking: string; current: string; never: string; checksum: string; failed(error: string): string;
    };
    /** The list of the replays (SNKR-184) */
    replays: { title: string; none: string; shots(count: number): string; commentary: string; newCommentaries: Record<'asLive' | 'knowing' | 'guessing', string>; anew: string; save: string; play: string };
    replay: {
        title(shot: number, shots: number): string;
        pause: string;
        resume: string;
        stop: string;
        keys: string;
        commentaries: Record<'live' | 'replay' | 'none', string>;
        /** The commentary for the replay is being written: so many shots, about so long still (s; null: not known yet) */
        writing: string;
        written(shots: number, of: number, left: number | null): string;
        /** The record was made with another physics */
        otherPhysics: string;
        failed(error: string): string;
    };
}

export type TurnHow = Extract<ChoiceOption, { kind: 'turn' }>['how'];

/**
 * The words and the phrases of the messages of the rules; the names of the players and of the balls come in
 * already worded.
 */
export interface RulesWords {
    balls: Record<'white' | BallColor, string>;
    anyColor: string;
    freeBall(ball: string): string;
    zones: Record<CueBallZone, string>;
    groups: Record<PoolBallSkin, Record<PoolGroup, string>>;

    fouls: {
        /** The foul when nothing else is known */
        foul: string;
        noBallHit: string;
        wrongBallFirst(hit: string, ballOn: string | null): string;
        cueBallPotted: string;
        cueBallPottedOnBreak: string;
        pushedTouching(ball: string): string;
        freeBallSnookered(ball: string): string;
        nominatedSnookered(ball: string): string;
        wrongPot(balls: string): string;
        opponentBallPotted: string;
        noRailAfterContact: string;
        noCushion: string;
        breakRails(reached: number, required: number): string;
        time: string;
    };

    turns: Record<TurnHow, string>;
    /** More than one visit */
    visits(count: number): string;
    eightSpotted: string;
    rerack(breaker: string): string;
    restore(player: string): string;
    /** The button of the dialog with one choice */
    play: string;

    messages: {
        foul(what: string): string;
        decides(player: string): string;
        chooses(player: string): string;
        penalty(player: string, points: number): string;
        missWarning(player: string): string;
        timeUp: string;
        frameWonBy(player: string): string;
        tieAfterLastBlack: string;
        blueDecider: string;
        blueDeciderRules: string;
        drawStarts(player: string): string;
        deciderAttempt(player: string, potted: boolean): string;
        nextAttempt(player: string): string;
        respottedBlackTitle(score: number): string;
        respottedBlack(starter: string): string;
        thirdFoulInRow(player: string, points: number): string;
        twoFoulsInRow(player: string): string;
        illegalBreak: string;
        railsShortfall(reached: number, required: number): string;
        headStringShortfall(reached: number, required: number): string;
        pointsShortfall(reached: number, required: number): string;
        crossingsShortfall(reached: number, required: number): string;
        softBreakShortfall(reached: number, required: number): string;
        breakFoul: string;
        breakFoulRerack(reached: number, required: number, breaker: string): string;
        straightBreakRule: string;
        eightAndCueBallOnBreak: string;
        eightOnBreak: string;
        breaksAgain(breaker: string): string;
        bothGroupsPotted: string;
        chooseYourGroup: string;
        pushOut: string;
        uncalledPot: string;
    };

    /** The notes under the panels (the group is named after the balls) */
    notes: Record<Exclude<BoardNote['kind'], 'group'>, string>;
    pocketSides: Record<'left' | 'right', string>;
}
