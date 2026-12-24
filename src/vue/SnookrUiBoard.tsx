import { defineComponent } from 'vue';
import type { PropType, VNode } from 'vue';
import type { GameState } from '../classes/SnookrController';
import { claudeAway, isClaudeSeat, seatSpinDotBlur } from '../classes/seats';
import { getPoolVariant } from '../classes/snookrPoolGames';
import { claudeView, setLook } from '../claude/claudeView';
import type { BoardNote } from '../rules';
import { texts } from '../texts/i18n';
import { ballName, describeNote } from '../texts/rulesTexts';
import { SnookrUiBar } from './SnookrUiBar';
import { SnookrUiPlayerPanel } from './SnookrUiPlayerPanel';
import { SnookrUiRoundButton } from './SnookrUiRoundButton';
import { SnookrUiSoundMenu } from './SnookrUiSoundMenu';
import { SnookrUiSpinnerBall } from './SnookrUiSpinnerBall';

type NoteTone = 'warning' | 'good' | 'gold';

const NOTE_CLASSES: Record<NoteTone, string> = {
    warning: 'snookr-ui-board__warning',
    good: 'snookr-ui-board__free-ball',
    gold: 'snookr-ui-board__frame-ball',
};

/**
 * The colour of the note: warning orange, good green, gold golden; the blues of the decider are golden for the
 * player at the table.
 */
function noteTone(note: BoardNote, current: boolean): NoteTone | null {
    switch (note.kind) {
        case 'snookered':
        case 'touchingBall':
        case 'twoFoulsInRow':
        case 'ballsOwed':
            return 'warning';
        case 'freeBall':
        case 'visits':
        case 'freeShot':
        case 'pushOutAllowed':
            return 'good';
        case 'frameBall':
        case 'onTheEight':
            return 'gold';
        case 'deciderPots':
            return current ? 'gold' : null;
        default:
            return null;
    }
}

export const SnookrUiBoard = defineComponent({
    name: 'SnookrUiBoard',
    props: {
        gameState: { type: Object as PropType<GameState>, required: true },
        onMenu: { type: Function as PropType<() => void>, required: true },
        onConcede: { type: Function as PropType<() => void>, required: true },
        onExtendShotClock: { type: Function as PropType<() => void>, required: true },
        onHoldClaude: { type: Function as PropType<(held: boolean) => void>, required: true },
    },
    setup(props) {
        /**
         * Notes under the player's panel: the break of the player at the table, then the notes of the rules (e.g. the
         * position of the player at the table, the snookers a player needs).
         */
        function tabItems(player: number): VNode[] {
            const { players, currentPlayer, notes, game, rules } = props.gameState;
            const { ui } = texts();
            const items: VNode[] = [];

            if (player === currentPlayer) {
                const breakValue = players[player]?.breakValue ?? 0;
                if (breakValue > 0) {
                    items.push(<span>{ui.breakScore} <b>{breakValue}</b></span>);
                }
            }
            const textContext = {
                names: [players[0].name, players[1].name] as const,
                skin: getPoolVariant(game ?? '', rules)?.skin ?? 'numbered',
            };
            notes[player].forEach(note => {
                const { text, value } = describeNote(note, textContext);
                const tone = noteTone(note, player === currentPlayer);
                items.push(
                    <span class={tone && NOTE_CLASSES[tone]}>
                        {text}
                        {value !== undefined && <> <b>{value}</b></>}
                    </span>,
                );
            });

            const { pushOutAllowed, currentGameState, call, shotClock } = props.gameState;
            if (player === currentPlayer && shotClock && currentGameState.shooting) {
                const human = !isClaudeSeat(props.gameState.seats[player]);
                // WEPF 6j: the last five seconds are counted aloud
                const seconds = Math.ceil(shotClock.remaining);
                items.push(<span class={{ [NOTE_CLASSES.warning]: seconds <= 5 }}>{ui.shotTime} <b>{seconds}</b></span>);
                // Claude takes its extension through its API
                if (shotClock.extension > 0 && !shotClock.extended[player] && human) {
                    items.push(
                        <button
                            type="button"
                            class="snookr-ui-board__declare"
                            title={ui.extension}
                            onClick={() => props.onExtendShotClock()}
                        >
                            +{shotClock.extension} s
                        </button>,
                    );
                }
            }
            if (player === currentPlayer && pushOutAllowed && currentGameState.shooting) {
                const declared = !!call?.pushOut;
                // WPA 5.4: the player declares the push out before the shot
                items.push(
                    <button
                        type="button"
                        class={['snookr-ui-board__declare', { 'is-active': declared }]}
                        aria-pressed={declared}
                        onClick={() => {
                            props.gameState.call = declared ? null : { pushOut: true };
                            props.gameState.calling = false;
                        }}
                    >
                        {ui.pushOut}
                    </button>,
                );
            }

            const { callOptions, calling } = props.gameState;
            if (player === currentPlayer && callOptions && currentGameState.shooting) {
                const safety = !!call?.safety;
                // the ball, the rails and the pocket are marked on the table
                const rails = call?.rails?.length ? ui.calledRails(call.rails.length) : '';
                let label: string;
                let hint: string;
                if (callOptions.pocketChoice) {
                    // one-pocket: without a choice the breaker gets the pocket on the other side than the cue ball
                    label = call?.pocket !== undefined ? ui.pocketChosen : ui.choosePocket;
                    hint = ui.choosePocketHint;
                } else {
                    label = call?.ball
                        ? `${ui.called(ballName(call.ball))}${rails}${call.pocket !== undefined ? ui.calledPocket : ''}`
                        : (callOptions.pocket ? ui.callShot : ui.nominateBall);
                    hint = callOptions.rails ? ui.callHintRails : callOptions.pocket ? ui.callHintPocket : ui.callHintBall;
                }
                items.push(
                    <button
                        type="button"
                        class={['snookr-ui-board__declare', { 'is-active': calling }]}
                        aria-pressed={calling}
                        title={hint}
                        onClick={() => props.gameState.calling = !calling}
                    >
                        {label}
                    </button>,
                );
                if (callOptions.safety) {
                    items.push(
                        <button
                            type="button"
                            class={['snookr-ui-board__declare', { 'is-active': safety }]}
                            aria-pressed={safety}
                            onClick={() => {
                                props.gameState.call = safety ? null : { safety: true };
                                props.gameState.calling = false;
                            }}
                        >
                            {ui.safety}
                        </button>,
                    );
                }
            }

            return items;
        }

        return () => {
            const { players, currentPlayer, raceTo, spinPower, currentGameState, winner, frameClock, seats, claudeHeld, replay } = props.gameState;
            const canHold = winner === null && !replay;
            const frameSeconds = frameClock === null ? 0 : Math.ceil(frameClock);
            // Claude concedes through its API
            const canConcede = currentGameState.shooting && winner === null && !isClaudeSeat(seats[currentPlayer]);
            const { ui } = texts();

            return (
                <div class="snookr-ui-board">
                    <div class="snookr-ui-board__wrap">
                        <SnookrUiBar class="snookr-ui-board__bar">
                            <SnookrUiPlayerPanel player={players[0]} seat={seats[0]} away={claudeAway(props.gameState, 0)} current={currentPlayer === 0} />
                            <div class="snookr-ui-board__frames">
                                <span>{players[0].framesWon}</span>
                                {/* best of: the number of frames that decides the match */}
                                {frameClock === null
                                    ? <small>({2 * raceTo - 1})</small>
                                    // Snooker Shootout R1: the time left of the frame
                                    : <small class={{ [NOTE_CLASSES.warning]: frameSeconds <= 60 }}>{Math.floor(frameSeconds / 60)}:{String(frameSeconds % 60).padStart(2, '0')}</small>}
                                <span>{players[1].framesWon}</span>
                            </div>
                            <SnookrUiPlayerPanel player={players[1]} seat={seats[1]} away={claudeAway(props.gameState, 1)} current={currentPlayer === 1} right />
                        </SnookrUiBar>
                        {[0, 1].map(player => {
                            const items = tabItems(player);
                            return items.length > 0 && (
                                <div class={['snookr-ui-board__tab', player === 1 ? 'snookr-ui-board__tab--right' : 'snookr-ui-board__tab--left']}>
                                    {items}
                                </div>
                            );
                        })}
                    </div>
                    <SnookrUiSpinnerBall spinPower={spinPower} blur={seatSpinDotBlur(seats[currentPlayer])} played={currentGameState.playing} />
                    <SnookrUiSoundMenu gameState={props.gameState} />
                    {seats.some(isClaudeSeat) && (
                        <SnookrUiRoundButton
                            title={claudeHeld ? ui.holdClaude.release : ui.holdClaude.hold}
                            dimmed={!canHold}
                            onClick={() => canHold && props.onHoldClaude(!claudeHeld)}
                        >
                            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                                <path d={claudeHeld ? 'M8 5.5v13l10.5-6.5z' : 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z'} fill="currentColor" />
                            </svg>
                        </SnookrUiRoundButton>
                    )}
                    {seats.some(isClaudeSeat) && (
                        <SnookrUiRoundButton title={ui.claude.planLook[claudeView.look]} onClick={() => setLook(claudeView.look === 'tv' ? 'game' : 'tv')}>
                            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                                {claudeView.look === 'tv'
                                    ? <path d="M4 8h16v11H4zM8 3.5l4 4.5 4-4.5" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" fill="none" />
                                    // a ball and its way, as the game draws the plan
                                    : [
                                        <circle cx="7.5" cy="16.5" r="3.5" fill="currentColor" />,
                                        <path d="M11.5 12.5L20 4" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none" />,
                                    ]}
                            </svg>
                        </SnookrUiRoundButton>
                    )}
                    <SnookrUiRoundButton
                        title={ui.concedeFrame}
                        dimmed={!canConcede}
                        onClick={() => canConcede && props.onConcede()}
                    >
                        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                            <path d="M6 21V4" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none" />
                            <path d="M7 4.5c3-1.6 5.5 1.6 8.5 0s3.5-.5 3.5-.5v8s-.5-1-3.5.5-5.5-1.6-8.5 0z" fill="currentColor" />
                        </svg>
                    </SnookrUiRoundButton>
                    <SnookrUiRoundButton
                        title={ui.menu}
                        onClick={() => props.onMenu()}
                    >
                        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                            <path d="M5 7h14M5 12h14M5 17h14" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none" />
                        </svg>
                    </SnookrUiRoundButton>
                </div>
            );
        };
    },
});
