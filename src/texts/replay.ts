/** The matches played again. */
export interface ReplayTexts {
    /** The list of the replays (SNKR-184) */
    replays: { title: string; none: string; shots(count: number): string; commentary: string; newCommentaries: Record<'asLive' | 'knowing' | 'guessing', string>; anew: string; save: string; play: string };
    /** A record played again (SNKR-61): Ctrl+O opens the file */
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
        failed(error: string): string;
        /** Why a match cannot be played again, said by failed: recorded by an older game or a newer one (SNKR-195) */
        troubles: Record<'older' | 'newer', string>;
    };
    /** The last shot of the match played again in the middle of it (SNKR-163) */
    shotReplay: { last: string; title: string; play: string; slowdown(times: number): string; previous: string; next: string };
}

export const pl: ReplayTexts = {
    replays: { title: 'Powtórki', none: 'Nie ma jeszcze żadnego meczu do obejrzenia.', shots: count => `uderzenia: ${count}`, commentary: 'Komentarz', newCommentaries: { asLive: 'nowy, jak na żywo', knowing: 'nowy: powtórka, zna wynik', guessing: 'nowy: powtórka, nie zna wyniku' }, anew: 'Napisz go od nowa', save: 'Zapisz do pliku', play: 'Odtwórz' },
    replay: {
        title: (shot, shots) => `Powtórka · uderzenie ${shot}/${shots}`,
        pause: 'Pauza',
        resume: 'Dalej',
        stop: 'Koniec',
        keys: 'Spacja: pauza · Esc: koniec',
        commentaries: { live: 'komentarz z meczu', replay: 'komentarz do powtórki', none: 'bez komentarza' },
        writing: 'Komentator się przygotowuje',
        written: (shots, of, left) => `uderzenia: ${shots}/${of}${left === null ? '' : ` · jeszcze ok. ${left < 60 ? `${Math.max(5, Math.ceil(left / 5) * 5)} s` : `${Math.round(left / 60)} min`}`}`,
        failed: error => `Nie da się odtworzyć: ${error}`,
        troubles: { older: 'mecz nagrany w starszej, niezgodnej wersji gry', newer: 'mecz nagrany w nowszej wersji gry, zaktualizuj ją' },
    },
    shotReplay: { last: 'Powtórz uderzenie', title: 'Powtórka uderzenia', play: 'Odtwórz w zwolnieniu:', slowdown: times => times === 1 ? 'Od początku, normalne tempo' : `Od początku, ${times} razy wolniej`, previous: 'Poprzednie uderzenie', next: 'Następne uderzenie' },
};

export const en: ReplayTexts = {
    replays: { title: 'Replays', none: 'There is no match to watch yet.', shots: count => `shots: ${count}`, commentary: 'Commentary', newCommentaries: { asLive: 'new, as if live', knowing: 'new: a replay, knows the result', guessing: 'new: a replay, does not know the result' }, anew: 'Write it anew', save: 'Save to a file', play: 'Play' },
    replay: {
        title: (shot, shots) => `Replay · shot ${shot}/${shots}`,
        pause: 'Pause',
        resume: 'Play',
        stop: 'End',
        keys: 'Space: pause · Esc: end',
        commentaries: { live: 'commentary of the match', replay: 'commentary for the replay', none: 'no commentary' },
        writing: 'The commentator is getting ready',
        written: (shots, of, left) => `shots: ${shots}/${of}${left === null ? '' : ` · about ${left < 60 ? `${Math.max(5, Math.ceil(left / 5) * 5)} s` : `${Math.round(left / 60)} min`} more`}`,
        failed: error => `Cannot replay: ${error}`,
        troubles: { older: 'the match was recorded by an older version of the game, not compatible', newer: 'the match was recorded by a newer version of the game, update it' },
    },
    shotReplay: { last: 'Replay the shot', title: 'Replay of the shot', play: 'Play in slow motion:', slowdown: times => times === 1 ? 'From the start, normal speed' : `From the start, ${times} times slower`, previous: 'The shot before', next: 'The next shot' },
};
