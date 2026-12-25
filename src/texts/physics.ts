import type { PhysicsPresetId, TestShotId } from '../physics/physicsPresets';
import type { PhysicsTuning } from '../physics/realPhysics';

/** The panel of the physics. */
export interface PhysicsTexts {
    /** The physics of the table (SNKR-190): the ready sets, the values with what they do, the test shots with what to look at */
    physics: {
        title: string; open: string; own: string; values: string;
        presets: Record<PhysicsPresetId, { name: string; about: string }>;
        knobs: Record<keyof PhysicsTuning, { label: string; hint: string }>;
        shots: string; tests: Record<TestShotId, { name: string; look: string }>;
        trial: string; claude: string; replay: string;
    };
}

export const pl: PhysicsTexts = {
    physics: {
        title: 'Fizyka stołu',
        open: 'Fizyka stołu…',
        own: 'Własne ustawienia.',
        values: 'Dokładne wartości',
        presets: {
            balanced: { name: 'Wyważony', about: 'Wartości ze środka realnych zakresów, tempo trochę szybsze niż w realu.' },
            tv: { name: 'Turniejowy', about: 'Nowe, szybkie sukno i żywe bandy. Bile toczą się długo, boczna trzyma się dłużej.' },
            club: { name: 'Klubowy', about: 'Wolniejsze, zużyte sukno i twardsze bandy. Bile szybciej stają, pozycja jest łatwiejsza.' },
            spin: { name: 'Efektowny', about: 'Więcej rotacji niż w realu: dłuższy powrót, szersze łuki, boczna mocno skręca na bandach.' },
        },
        knobs: {
            timeScale: { label: 'Tempo', hint: 'Ile razy szybciej niż na prawdziwym stole; tory te same' },
            rollingResistance: { label: 'Opór toczenia', hint: 'Mniej: szybsze sukno, bile toczą się dłużej' },
            slidingFriction: { label: 'Tarcie ślizgu', hint: 'Mniej: bila dłużej się ślizga, rotacja działa dalej, łuki są szersze' },
            sideSpinLoss: { label: 'Gaśnięcie bocznej', hint: 'Mniej: boczna zostaje na dalsze bandy' },
            maxTipOffset: { label: 'Największa rotacja', hint: 'Jak daleko od środka bili może trafić kij (w promieniach bili)' },
            maxShotSpeed: { label: 'Największa siła (m/s)', hint: 'Prędkość białej po najmocniejszym uderzeniu w snookerze' },
            ballRestitution: { label: 'Sprężystość bil', hint: 'Więcej: biała po pełnym trafieniu staje dokładniej' },
            ballFrictionScale: { label: 'Tarcie bil', hint: '1 jak w pomiarach, 0: bila idzie dokładnie po linii trafienia' },
            cushionRestitution: { label: 'Sprężystość band', hint: 'Więcej: żywsze bandy' },
            cushionFriction: { label: 'Tarcie band', hint: 'Więcej: boczna mocniej zmienia kąt odbicia' },
            cushionSpeedLoss: { label: 'Strata band przy sile', hint: 'O ile maleje sprężystość band na każdy m/s ponad 2,5' },
        },
        shots: 'Uderzenia próbne',
        tests: {
            stop: { name: 'Stop', look: 'Pełne trafienie z bliska, bez rotacji: biała ma prawie stanąć.' },
            follow: { name: 'Górna', look: 'Biała na chwilę przystaje, potem rusza za bilą.' },
            draw: { name: 'Dolna', look: 'Biała wraca, najpierw wolno, potem przyspiesza.' },
            drawfar: { name: 'Dolna z daleka', look: 'Ta sama rotacja, ale na dystansie słabnie.' },
            cutsoft: { name: 'Cięcie wolno', look: 'Biała rusza po stycznej i od razu zakręca, na ok. 30° od linii uderzenia.' },
            cuthard: { name: 'Cięcie mocno', look: 'Ten sam układ: łuk zaczyna się dużo dalej.' },
            cutdraw: { name: 'Cięcie z dolną', look: 'Biała po stycznej, potem łuk do tyłu.' },
            side0: { name: 'Prosto w bandę, pełna boczna', look: 'Biała nie wraca po linii, tylko odchodzi w stronę bocznej.' },
            angle: { name: 'Banda 45°, bez bocznej', look: 'Punkt odniesienia dla dwóch następnych.' },
            running: { name: 'Banda 45°, boczna zgodna', look: 'Odbicie szersze i żywsze.' },
            check: { name: 'Banda 45°, boczna przeciwna', look: 'Odbicie krótsze i wolniejsze.' },
            anglehard: { name: 'Banda 45° mocno', look: 'Wychodzi krócej niż wolna, szeroki łuk za bandą.' },
            lag: { name: 'Wzdłuż stołu i z powrotem', look: 'Naturalność toczenia: hamowanie i ostatni metr.' },
            around: { name: 'Dookoła stołu', look: 'Mocno po kilku bandach: ile zostaje prędkości i bocznej.' },
        },
        trial: 'Przerwa w meczu: uderzaj na próbę, ile chcesz. Po zamknięciu panelu bile wrócą na swoje miejsca.',
        claude: 'Claude dobiera uderzenia do stołu „Wyważony”: na innym będzie się częściej mylił.',
        replay: 'Powtórka gra na takim stole, jaki był w meczu. Zmiany wrócą po jej końcu.',
    },
};

export const en: PhysicsTexts = {
    physics: {
        title: 'Table physics',
        open: 'Table physics…',
        own: 'Your own settings.',
        values: 'Exact values',
        presets: {
            balanced: { name: 'Balanced', about: 'The middle of the real ranges, the tempo a little faster than real.' },
            tv: { name: 'Tournament', about: 'New, fast cloth and lively cushions. The balls roll long, the side spin lasts longer.' },
            club: { name: 'Club', about: 'Slower, worn cloth and harder cushions. The balls stop sooner, position is easier.' },
            spin: { name: 'Spectacular', about: 'More spin than real: longer draw, wider curves, the side spin turns a lot on the cushions.' },
        },
        knobs: {
            timeScale: { label: 'Tempo', hint: 'How many times faster than on a real table; the paths are the same' },
            rollingResistance: { label: 'Rolling resistance', hint: 'Less: a faster cloth, the balls roll longer' },
            slidingFriction: { label: 'Sliding friction', hint: 'Less: the ball slides longer, the spin works further, the curves are wider' },
            sideSpinLoss: { label: 'Loss of side spin', hint: 'Less: the side spin stays for the next cushions' },
            maxTipOffset: { label: 'Most spin', hint: 'How far from the centre of the ball the cue may hit (in radii of the ball)' },
            maxShotSpeed: { label: 'Most power (m/s)', hint: 'The speed of the cue ball after the strongest shot in snooker' },
            ballRestitution: { label: 'Bounce of the balls', hint: 'More: after a full hit the cue ball stops more exactly' },
            ballFrictionScale: { label: 'Friction of the balls', hint: '1 as measured, 0: the ball goes exactly along the line of the hit' },
            cushionRestitution: { label: 'Bounce of the cushions', hint: 'More: livelier cushions' },
            cushionFriction: { label: 'Friction of the cushions', hint: 'More: the side spin changes the angle of the rebound more' },
            cushionSpeedLoss: { label: 'Loss of the cushions at speed', hint: 'How much less the cushions bounce for every m/s over 2.5' },
        },
        shots: 'Test shots',
        tests: {
            stop: { name: 'Stop', look: 'A full hit from close, no spin: the cue ball should almost stop.' },
            follow: { name: 'Follow', look: 'The cue ball halts for a moment, then goes after the ball.' },
            draw: { name: 'Draw', look: 'The cue ball comes back, slowly first, then faster.' },
            drawfar: { name: 'Draw from afar', look: 'The same spin, but it fades over the distance.' },
            cutsoft: { name: 'Soft cut', look: 'The cue ball leaves along the tangent and turns at once, about 30° off the line of the shot.' },
            cuthard: { name: 'Hard cut', look: 'The same position: the curve begins much further.' },
            cutdraw: { name: 'Cut with draw', look: 'The cue ball along the tangent, then a curve backwards.' },
            side0: { name: 'Straight into the cushion, full side', look: 'The cue ball does not come back on its line, it leaves to the side of the spin.' },
            angle: { name: 'Cushion at 45°, no side', look: 'To compare the next two with.' },
            running: { name: 'Cushion at 45°, running side', look: 'A wider and livelier rebound.' },
            check: { name: 'Cushion at 45°, check side', look: 'A shorter and slower rebound.' },
            anglehard: { name: 'Cushion at 45°, hard', look: 'It comes off shorter than the slow one, with a wide curve after the cushion.' },
            lag: { name: 'Up the table and back', look: 'How natural the rolling is: the slowing down and the last metre.' },
            around: { name: 'Around the table', look: 'Hard over several cushions: how much speed and side spin is left.' },
        },
        trial: 'The match is paused: try as many shots as you like. The balls go back to their places when you close the panel.',
        claude: 'Claude chooses its shots for the “Balanced” table: on another one it will miss more often.',
        replay: 'The replay plays on the table of the match. Changes count after it ends.',
    },
};
