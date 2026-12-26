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
        /** The question of the menu button */
        leaveTitle: string; leaveDescription: string; stay: string;
    };
}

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
        leaveTitle: 'End the training?', leaveDescription: 'The layout of the balls is lost and you go back to the menu.', stay: 'Go on',
    },
};
