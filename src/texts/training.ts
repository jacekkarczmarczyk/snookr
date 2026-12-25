/** The training: a table without a match (SNKR-225). */
export interface TrainingTexts {
    training: {
        title: string;
        play: string; playHint: string;
        arrange: string; arrangeHint: string;
        restore: string; restoreHint: string;
        clear: string; clearHint: string;
        rack: string; rackHint: string;
        /** Before the balls beside the table; what to do with one; when there are none */
        off: string; offHint: string; noneOff: string;
        /** Under the board while the shots are played */
        playing: string;
    };
}

export const pl: TrainingTexts = {
    training: {
        title: 'Trening',
        play: 'Graj', playHint: 'Mysz uderza, bil nie przesuwa (klawisz U przełącza)',
        arrange: 'Ustawiaj', arrangeHint: 'Mysz przesuwa bile, nie uderza (klawisz U przełącza)',
        restore: 'Od nowa', restoreHint: 'Bile wracają dokładnie tam, gdzie zostały ustawione (klawisz R)',
        clear: 'Zdejmij bile', clearHint: 'Na stole zostaje tylko biała',
        rack: 'Do rozbicia', rackHint: 'Wszystkie bile jak na początku partii',
        off: 'Obok stołu', offHint: 'Przeciągnij na stół albo kliknij', noneOff: 'Bilę przeciągnij poza stół, żeby ją zdjąć',
        playing: 'Bez reguł i wyniku: bile zostają tam, gdzie staną',
    },
};

export const en: TrainingTexts = {
    training: {
        title: 'Training',
        play: 'Play', playHint: 'The mouse shoots, it moves no ball (the U key switches)',
        arrange: 'Arrange', arrangeHint: 'The mouse moves the balls, it does not shoot (the U key switches)',
        restore: 'Again', restoreHint: 'The balls go back exactly where they were set (the R key)',
        clear: 'Clear', clearHint: 'Only the cue ball stays on the table',
        rack: 'Rack', rackHint: 'All the balls as for the break',
        off: 'Off the table', offHint: 'Drag it onto the table or click', noneOff: 'Drag a ball off the table to take it away',
        playing: 'No rules and no score: the balls stay where they stop',
    },
};
