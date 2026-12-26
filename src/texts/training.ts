/** The training: a table without a match (SNKR-225). */
export interface TrainingTexts {
    training: {
        title: string;
        /** The button that opens it */
        train: string;
        undo: string; undoHint: string;
        redo: string; redoHint: string;
        restore: string; restoreHint: string;
        /** The shots since the last restore or rack played again; the title meanwhile */
        replay: string; replayed(of: { shot: number; of: number }): string;
        clear: string; clearHint: string;
        rack: string; rackHint: string;
        /** Before the balls beside the table; what to do with one; when there are none */
        off: string; offHint: string; noneOff: string;
        /** Its settings, not those of the matches; what a click on the loudspeaker does */
        settings: string; soundOn: string; soundOff: string;
        /** The button of Claude: it is connected (what a click does then), or not */
        claudeOn: string; claudeOff: string;
        /** Asks Claude for a shot, pointed at with clicks on the table or of its own choice (askAny); what comes of it */
        ask: string; askHint: string; askOff: string; askPoint: string; askAny: string; askSend: string; askSendHint: string; askCancel: string;
        /** The dialog before it is sent: what else Claude is to know */
        noteTitle: string; notePlaceholder: string; noteHint: string;
        /** e.g. 5 → top right pocket, over 3 */
        askTo(pocket: { along: string; across: string }): string; askThrough: string;
        /** Claude waits for it, has it, or does not wait: it has to be told in the conversation */
        askSent: string; askTaken: string; askNobody: string;
        /** The game itself looks for the shot; what it played, and when there is none; the sides: x1 at the top, y0 on the left */
        askSearched: string;
        playedShot(shot: { ball: string; kick: ('x0' | 'x1' | 'y0' | 'y1')[]; bank: ('x0' | 'x1' | 'y0' | 'y1')[]; over: string[]; pocket: string }): string;
        notFound(shot: { ball: string | null; pocket: string | null }): string;
        /** The question of the menu button */
        leaveTitle: string; leaveDescription: string; stay: string;
    };
}

const PL_POCKETS: Record<string, string> = { lt: 'lewej górnej', mt: 'środkowej górnej', rt: 'prawej górnej', lb: 'lewej dolnej', mb: 'środkowej dolnej', rb: 'prawej dolnej' };
const PL_SIDES = { x0: 'dolnej', x1: 'górnej', y0: 'lewej', y1: 'prawej' };
const EN_POCKETS: Record<string, string> = { lt: 'top left', mt: 'top middle', rt: 'top right', lb: 'bottom left', mb: 'bottom middle', rb: 'bottom right' };
const EN_SIDES = { x0: 'bottom', x1: 'top', y0: 'left', y1: 'right' };
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export const pl: TrainingTexts = {
    training: {
        title: 'Trening',
        train: 'Trenuj',
        undo: 'Cofnij', undoHint: 'Cofa ostatnie uderzenie albo przesunięcie bili (Ctrl+Z)',
        redo: 'Ponów', redoHint: 'Przywraca to, co zostało cofnięte (Ctrl+Y)',
        restore: 'Od nowa', restoreHint: 'Bile wracają dokładnie tam, gdzie zostały ustawione; historia zaczyna się od nowa (klawisz R)',
        replay: 'Powtórka uderzeń od ostatniego „Od nowa” albo „Do rozbicia”', replayed: ({ shot, of }) => `Powtórka: uderzenie ${shot} z ${of}`,
        clear: 'Zdejmij bile', clearHint: 'Na stole zostaje tylko biała',
        rack: 'Do rozbicia', rackHint: 'Wszystkie bile jak na początku partii; historia zaczyna się od nowa',
        off: 'Obok stołu', offHint: 'Przeciągnij na stół albo kliknij', noneOff: 'Bile przesuwasz myszą, także poza stół',
        settings: 'Ustawienia treningu', soundOn: 'Włącz dźwięk bil', soundOff: 'Wycisz dźwięk bil',
        claudeOn: 'Claude widzi stół, ustawia bile i uderza (kliknij, żeby rozłączyć)', claudeOff: 'Połącz z Claude\'em: zobaczy stół, będzie ustawiał bile i uderzał',
        ask: 'Poproś Claude\'a', askHint: 'Claude uderzy; możesz mu pokazać na stole, co ma zagrać', askOff: 'Najpierw połącz się z Claude\'em ikonką robota',
        askPoint: 'Możesz wskazać bilę, łuzę i bile po drodze', askAny: 'Wybór Claude\'a', askSend: 'Uderz', askSendHint: 'Claude policzy uderzenie i zagra', askCancel: 'Anuluj',
        noteTitle: 'Instrukcje dla Claude\'a', notePlaceholder: 'np. podwójny kick, 15 ma się odsunąć od czarnej', noteHint: 'Możesz nic nie pisać. Ctrl+Enter wysyła, Enter: nowa linia',
        askTo: ({ along, across }) => `${{ left: 'lewa', middle: 'środkowa', right: 'prawa' }[along]} ${{ top: 'górna', bottom: 'dolna' }[across]}`, askThrough: 'przez',
        askSent: 'Czekam na Claude\'a', askTaken: 'Claude liczy', askNobody: 'Claude nie czeka: napisz mu „zagraj”',
        askSearched: 'Szukam uderzenia',
        playedShot: ({ ball, kick, bank, over, pocket }) => {
            const off = (sides: (keyof typeof PL_SIDES)[]) => ` od ${sides.map(side => PL_SIDES[side]).join(' i ')} bandy`;
            return capital(`${kick.length ? `biała${off(kick)}, ` : ''}${ball}${bank.length ? off(bank) : ''}${over.length ? `, z pocałunkiem (${over.join(', ')}),` : ''} do ${PL_POCKETS[pocket]}`);
        },
        notFound: ({ ball, pocket }) => `Nie znalazłem uderzenia, po którym ${ball ?? 'jakaś bila'} wpada do ${pocket ? PL_POCKETS[pocket] : 'łuzy'}`,
        leaveTitle: 'Skończyć trening?', leaveDescription: 'Ustawienie bil przepadnie, wrócisz do menu.', stay: 'Trenuj dalej',
    },
};

export const en: TrainingTexts = {
    training: {
        title: 'Training',
        train: 'Train',
        undo: 'Undo', undoHint: 'Takes back the last shot or the last move of a ball (Ctrl+Z)',
        redo: 'Redo', redoHint: 'Does again what was taken back (Ctrl+Y)',
        restore: 'Again', restoreHint: 'The balls go back exactly where they were set; the history begins anew (the R key)',
        replay: 'Replay the shots since the last Again or Rack', replayed: ({ shot, of }) => `Replay: shot ${shot} of ${of}`,
        clear: 'Clear', clearHint: 'Only the cue ball stays on the table',
        rack: 'Rack', rackHint: 'All the balls as for the break; the history begins anew',
        off: 'Off the table', offHint: 'Drag it onto the table or click', noneOff: 'Drag the balls with the mouse, off the table too',
        settings: 'Settings of the training', soundOn: 'Turn the sound of the balls on', soundOff: 'Turn the sound of the balls off',
        claudeOn: 'Claude sees the table, sets the balls and shoots (click to disconnect)', claudeOff: 'Connect Claude: it will see the table, set the balls and shoot',
        ask: 'Ask Claude', askHint: 'Claude shoots; you may show it on the table what to play', askOff: 'Connect Claude with the robot button first',
        askPoint: 'You may click balls and a pocket', askAny: 'Claude\'s choice', askSend: 'Shoot', askSendHint: 'Claude works the shot out and plays it', askCancel: 'Cancel',
        noteTitle: 'Instructions for Claude', notePlaceholder: 'e.g. a double kick, move the 15 away from the black', noteHint: 'You may leave it empty. Ctrl+Enter sends, Enter: a new line',
        askTo: ({ along, across }) => `${across} ${along}`, askThrough: 'over',
        askSent: 'Waiting for Claude', askTaken: 'Claude works it out', askNobody: 'Not listening: write to Claude',
        askSearched: 'Looking for a shot',
        playedShot: ({ ball, kick, bank, over, pocket }) => {
            const off = (sides: (keyof typeof EN_SIDES)[]) => ` off the ${sides.map(side => EN_SIDES[side]).join(' and ')} cushion${sides.length > 1 ? 's' : ''}`;
            return capital(`${kick.length ? `the cue ball${off(kick)}, ` : ''}${ball}${bank.length ? off(bank) : ''}${over.length ? `, with a kiss (${over.join(', ')}),` : ''} to the ${EN_POCKETS[pocket]} pocket`);
        },
        notFound: ({ ball, pocket }) => `I found no shot that pots ${ball ?? 'a ball'}${pocket ? ` in the ${EN_POCKETS[pocket]} pocket` : ''}`,
        leaveTitle: 'End the training?', leaveDescription: 'The layout of the balls is lost and you go back to the menu.', stay: 'Go on',
    },
};
