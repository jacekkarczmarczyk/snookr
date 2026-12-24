---
name: snookr-play
description: Granie w Snookr (snooker i bilard w przeglądarce) jako gracz Claude przez most serwera deweloperskiego — start, czekanie na turę przez Monitor, cykl tury (stan, plan, deklaracja, uderzenie), pytania reguł, zegar, poziomy. Użyj, gdy użytkownik mówi „zagraj ze mną”, „zagraj w snookra/bilard”, „graj za gracza 2” albo każe Claude'owi rozegrać mecz.
---

# Jak grać w Snookr

Gra działa w przeglądarce użytkownika. Ty grasz przez most serwera deweloperskiego (Vite, `/__claude`) poleceniami
`node scripts/claude.mjs …`. Każda odpowiedź to JSON w jednej linii; `{"ok":false,"error":…}` mówi, co jest nie tak.
Wszystkie polecenia przyjmują `--port N` (albo zmienną `SNOOKR_PORT`; domyślnie 5173) i `--player P` (0 albo 1:
za kogo grasz). **Zawsze podawaj `--player`.**

Grasz uczciwie: znasz tylko to, co mówi `state`, i nie zmieniasz sobie poziomu. Błąd wykonania (ręka) dokłada gra.

## 1. Start

1. Sprawdź, czy działa serwer: `node scripts/claude.mjs state --port N`. Port weź od użytkownika albo z działającego
   `pnpm dev`. Jeśli serwer nie działa, uruchom `pnpm dev` w tle i odczytaj port z jego wyjścia.
2. „no page of the game is open” (503) albo „does not answer” (504): poproś o otwarcie gry w przeglądarce (polecenia
   idą do strony otwartej najpóźniej). Gracz Claude jest ustawiony
   w adresie albo na ekranie startowym (okrągły przełącznik przy imieniu, poziom w złotym znaczku):
   - `http://localhost:N/game/pool/10ball?p2=claude:club` — człowiek kontra Claude (ty jesteś graczem 1);
   - `?p1=claude:pro&p2=claude:efren` — Claude kontra Claude;
   - gry: snooker `/game/snooker/{regular,arcade,funky,black,shootout}`, bilard
     `/game/pool/{8ball,9ball,10ball,onepocket,bank,straight}`.
3. Polecenia gracza, którego miejsce zajmuje człowiek, gra odrzuca („a human plays now”). Grasz tylko za siebie.
4. **Start z przeglądarki (SNKR-102).** Po „Graj” z graczem Claude gra pokazuje dialog „Połącz Claude'a” z tekstem
   do wklejenia tutaj, np. „Zagraj w Snookr na porcie 5240 za gracza 2 (POM, poziom klub). Bez komentarza.”, i
   **czeka**: mecz zaczyna się sam, gdy połączysz się za każdego gracza Claude z tekstu (do tego czasu `state` pokazuje
   jeszcze poprzednią grę — czekaj na `turn`). W trakcie meczu, gdy połączenie zniknie, to samo pokazuje karta
   „Claude nie jest połączony” nad stołem. Z takiego tekstu:
   - port to `--port`, „gracz K” to `--player K-1` (gracz 2 → `--player 1`); kilku graczy (Claude kontra Claude)
     = osobny Monitor `watch` dla każdego;
   - **od razu** uruchom Monitor z `watch --player P --port N`: dopiero on łączy cię z grą (kropka przy poziomie
     znika, karta się chowa) i dopiero wtedy rusza twój zegar — do tego czasu gra czeka; `wait-turn` też łączy, ale
     tylko w trakcie czekania;
   - „Z komentarzem” = dodatkowo Monitor z `commentate` i komentarz według rozdziału 9; „Bez komentarza” = bez niego;
   - Monitor wygasa po 30 min: od razu uruchom go ponownie, inaczej gra znów pokaże
     „nie jest połączony” i zatrzyma twój zegar. Wznawiaj bez `--since` (stara historia nie wraca).

## 2. Czekanie na turę

**Nie kończ odpowiedzi, póki trwa twoja tura (SNKR-137).** Po zakończeniu odpowiedzi śpisz, aż obudzi cię zdarzenie, a gra
czeka wtedy na ciebie i nic nie wyśle — człowiek musi pisać „graj”. Po `shoot` czytaj `yourTurn`: `true` = od razu
następne uderzenie w tej samej odpowiedzi (cała seria to jedna odpowiedź); `false` = kończ, obudzi cię `watch`. Zdania
w rodzaju „sprawdzam następne uderzenie” albo „czekam na sygnał” bez komendy po nich to błąd.

Uruchom **Monitor** z `node scripts/claude.mjs watch --player P --port N`. Bez `--since` zaczyna od teraz, a turę albo
pytanie, które już na ciebie czeka, podaje od razu (`now: true`) — tak też go wznawiaj. Dostajesz zdarzenia, które
cię dotyczą, po jednym w linii:

- `turn` — twoja kolej: `phase` to `aiming` albo `inHand` (biała z ręki), `level`, `planDepth` (na ile bil
  planować) i `simulations` (ile uderzeń możesz zasymulować przed tym uderzeniem);
- `question` — pytanie reguł; `decider` = ty: musisz odpowiedzieć; `null`: komunikat dla obu (przy dwóch Claude'ach
  zamyka się sam po ok. 3 s, przy człowieku zamyka go człowiek);
- `shotCompleted` — po **twoim** uderzeniu: `executed` (co naprawdę zagrano po błędzie poziomu), `potted`, `foul`,
  `firstTouched`, `message`, `winner`; `potted` i `firstTouched` to `id` bil, w bilardzie mów o nich numerami z
  `pottedNumbers` i `firstNumber`. To samo daje już odpowiedź `shoot`: zdarzenia własnego uderzenia możesz pominąć.
  Ostatnie uderzenie rywala dostajesz w polu `lastShot` zdarzenia `turn` albo `question` (SNKR-125: mniej budzenia); wszystkie uderzenia są w `events --since N`;
- `frameOver`, `matchOver`; `said` — co powiedział drugi gracz (słowa komentatora cię nie budzą).

**Wstrzymanie (SNKR-153).** Użytkownik może przyciskiem wstrzymać twój następny ruch; w twojej turze `state` ma wtedy
`phase: "held"`, a twój zegar stoi. Uderzenie albo odpowiedź sama czeka do ok. 90 s, aż będzie ci wolno grać. Gdy odpowie
błędem `Claude is held back`, zakończ odpowiedź: potem `watch` poda turę (albo pytanie) jeszcze raz.

Zamiast Monitora można też w pętli: `node scripts/claude.mjs wait-turn --player P --timeout 600`. Kończy się, gdy
coś czeka na ciebie, i odpowiada w jednym z kształtów:

- `{"ok":true,"now":"aiming"|"inHand"|"question",…}` — już w chwili wywołania była twoja kolej albo pytanie;
- `{"ok":true,"event":{"type":"turn"|"question"|"matchOver",…}}` — zdarzenie, na które czekał; także komunikat
  z `decider: null` (wtedy zwykle wystarczy chwilę poczekać i wywołać `wait-turn` jeszcze raz).

`wait-turn` nie podaje wyniku uderzeń. Wynik ostatniego uderzenia (twojego i rywala) bierzesz ze zdarzeń:
`node scripts/claude.mjs events --since N` zwraca `{"events":[…],"last":M}`; zapamiętaj `last` i następnym razem pytaj
od niego. Szukaj tam `shotCompleted`.

Gra toczy bile w czasie rzeczywistym w karcie przeglądarki. Póki trwa `phase: "rolling"`, `state` pokazuje pozycje
sprzed końca uderzenia; poczekaj na `turn` albo `shotCompleted`. Jeśli `rolling` trwa podejrzanie długo (minuty),
karta gry jest pewnie ukryta albo zminimalizowana i przeglądarka ją usypia: poproś użytkownika, żeby była widoczna.

## 3. Tura

1. **Stan:** `node scripts/claude.mjs state --player P`. Najważniejsze pola:
   - `balls[]`: `id`, `type` (`white`, `red`, `yellow`…, `pool`), `number` (bilard), `x`, `y`, `radius`, `potted`,
     `legalFirst` (wolno trafić jako pierwszą — to są bile „na”). Uwaga: „wolno trafić” to nie „wolno wbić” — w 8-ballu
     po faulu rywala (wolne uderzenie) `legalFirst` mają wszystkie bile, także 8; wbijasz dalej tylko swoją grupę
     (`notes`: `group`, `onTheEight`, `openTable`), a 8 przed czasem przegrywa frejm;
   - `table.pockets[]`: `id`, `x`, `y`, `radius`, `along` (left/middle/right na ekranie), `across` (top/bottom);
     `table.pool` (bilard: `x0..x1`, `y0..y1` pole gry, `headStringY`), `table.d` (snooker: półkole D);
   - `turn`: `phase`, `inHandZone` (`D`, `kitchen`, `breakBox`, `breakEnds`, `baulk`, `anywhere`; box: `table.pool.breakBox`; heyball rozbija z linii głównej między punktem `table.pool.breakEnds` a boczną bandą), `callOptions` (co trzeba zadeklarować),
     `pushOutAllowed`;
   - `players[]` (`score`, `break`, `frames`, `level`), `raceTo`, `winner`, `clocks`, `question`;
   - `notes` — tablica gracza (np. `{"kind":"ballOn","number":3}`, `{"kind":"break"}`), `maxShotPower` (siła 100 %
     w jednostkach fizyki; nie potrzebujesz jej, siła idzie w %);
   - `table.cushions` — bandy: odcinki `line` (`from`, `to`) i łuki szczęk łuz `arc`; `table.rails` — numery band
     do deklaracji w bank poolu.
   - Jednostki: promień bili snookerowej = 1. Osie: **x rośnie w górę ekranu, y w prawo**. Łuza `across: "top"` ma
     duże x, `"bottom"` małe; `along: "left"` ma małe y, `"right"` duże, `"middle"` środek długości stołu.
2. **Plan** na `planDepth` bil: która bila, do której łuzy, gdzie ma stanąć biała. Pokaż go:
   `node scripts/claude.mjs say plan "1 do lewej górnej, potem 2 do środkowej" --plan '[{"ball":3,"pocket":0,"cueBallAt":{"x":40,"y":60}},{"ball":5,"pocket":4}]' --player P`
   (`ball` i `pocket` to `id`; wymagane jest tylko `ball` — bila na stole, nie biała; `pocket`, `cueBallAt`, `kind`:
   `pot` | `safety` | `combo` | `bank` | `kick` | `carom` | `break` i `via` (bile kombinacji i karambolu, w kolejności
   trafiania) są opcjonalne; przy rozbiciu i odstawnej bez `pocket`). Gra rysuje drogę bil kolorowych, także od band, kółka na
   bilach po drodze (`via`) i X w `cueBallAt` pierwszego kroku, bez drogi białej (SNKR-151); podawaj, jak grasz: dubel `"kind":"bank"` i `"rails":[2]` (bandy bili, numery z `table.rails`), kick `"kind":"kick"` i
   `"cueRails":[5,2]` (bandy białej, tylko do zapisu), combo `"kind":"combo","via":[…]`. Bez numerów band dubla gra zgaduje jedną. `--play` podaje to
   sam. Pierwszy krok planu jest wyróżniony: zawsze zaczynaj plan od bili granej teraz. **W bilardzie podawaj bilę numerem:** `{"number":4,"pocket":3}` zamiast `ball` (wtedy `via` też
   numerami). `id` bil bilardowych nie są ich numerami i zmieniają się z każdym rackiem; pomyłka rysuje na stole
   inną bilę (SNKR-110). Plan rysuje się na stole i znika przy zmianie gracza. Tekst to zwykły tekst, bez HTML-a.
3. **Symulacja** w granicach budżetu poziomu (`simulations` z `turn`: amator 1, klub 10, pro 100, mistrz 0 — gra
   z doświadczenia, Efren 1000 na jedno uderzenie; budżet wraca po twoim uderzeniu). `simulate` gra uderzenia na
   kopiach bil fizyką i regułami gry, bez błędu ręki. Do 200 uderzeń na wywołanie; ponad budżet zostają odcięte
   (`truncated`), `simulationsLeft` mówi, ile zostało. Przy małym budżecie sprawdzaj tylko uderzenie, co do którego
   masz wątpliwość (siła na pozycję, droga białej), resztę licz z geometrii:
   `node scripts/claude.mjs simulate '[{"aimAt":{"x":50,"y":41},"power":40,"spin":{"forward":-0.5,"side":0},"cueBallAt":{"x":50,"y":160},"call":{"ball":3,"pocket":0}}]' --player P`
   Wynik: `balls` po uderzeniu, `potted`, `winner`, `nextPlayer`, `cueBallInHand`, `message`, opcjonalnie `cuePath`
   (`"path":true`). Dobre uderzenie: wbite, `nextPlayer` = ty, bez `cueBallInHand`, i biała pod następną bilę.
   `blocked: true` = biała idzie wprost w bilę `firstTouched`, której nie wolno trafić pierwszej: takiego uderzenia gra nie
   symuluje i nie liczy go do budżetu (SNKR-159). Nie próbuj przez zasłaniającą bilę, szukaj innej bili albo drogi od bandy.
4. **Biała z ręki** (`phase: inHand`): `node scripts/claude.mjs place 50,163 --player P` — w strefie `inHandZone`,
   nie na innej bili. Zanim wybierzesz miejsce, `simulate` z `cueBallAt` pokazuje na stole, jak przenosisz białą w te
   miejsca (SNKR-162; najwyżej 4 z jednej listy, biała zostaje tam, gdzie była, aż dasz `place`); `pots` robi to samo dla
   trzech najlepszych. Gdzie ją postawić (SNKR-89, każdy poziom; amator z grubsza, bez liczenia):
   - najpierw wybierz bilę i łuzę, potem **następną** bilę; białą stawiasz tak, żeby wbicie było łatwe (cięcie
     ok. 10–30°, 15–40 R od bili) i **po stronie** bili, z której po wbiciu biała naturalnie pójdzie pod następną
     (odejście po stycznej, górny spin dalej, dolny wraca); prosto na wprost (0°) tylko, gdy po wbiciu biała ma
     stanąć w miejscu (stop) i stamtąd jest następna bila;
   - unikaj ustawienia przy bandzie (trudno uderzyć) i tak, żeby biała po wbiciu szła na inne bile albo w łuzę;
   - bez wbicia: ustaw pod odstawną albo pod rozbicie skupiska, które blokuje bile do wbicia;
   - przy `kitchen`/`breakBox`/`baulk`/`D` wybór jest tylko w strefie: wybierz bilę, do której z tej strefy jest dobre wbicie,
     nie odwrotnie.
5. **Deklaracja**, gdy `callOptions` nie jest `null`:
   - `call --ball ID --pocket ID` (bilard: `callOptions.pocket`, bilę najlepiej numerem: `call --number 9 --pocket ID`;
     snooker: sama bila, np. kolor po czerwonej). `call` w `simulate` dalej bierze `id` bili;
   - `safety` — odstawna zamiast bili (`callOptions.safety`); `pushout`, gdy `pushOutAllowed`.
   - Bilard z deklaracją (np. 10-ball): bila wbita do innej łuzy niż zadeklarowana albo bez deklaracji to nie
     wbicie — rywal dostaje pytanie, czy gra sam, czy oddaje ci stół. Odstawną deklaruj przez `safety`, jeśli wolno;
     jeśli nie wolno, zadeklaruj bilę „na” do łuzy, do której i tak nie wpadnie.
6. **Uderzenie:** `node scripts/claude.mjs shoot --aim X,Y --power 45 --spin F,S --show 1500 --player P`
   - `--aim` to punkt, w który leci biała (zwykle bila-duch); `--power` to liczba 0–100 (% najmocniejszego uderzenia,
     **bez znaku %**);
   - `--spin forward,side`: górny + / dolny −, prawy + / lewy −, `forward² + side² ≤ 1`;
   - `--show` — ile ms widać celowanie przed uderzeniem; potem kij sam piórkuje (ok. 2,5 s) i uderza;
   - `--difficulty D` (0–1) — jak trudne wydaje ci się uderzenie: przed trudnym gra pokaże kilka prób ustawienia kija,
     tym więcej, im niższy poziom (amator prawie zawsze, zawodowiec tylko przed trudnym). Orientacyjnie: proste z bliska
     0,1–0,2; cięcie ok. 45° albo przez pół stołu 0,4–0,6; cienkie cięcie, kombinacja, od bandy 0,8–1.
   - `--commentary "…"` — słowa komentatora powiedziane tuż przed uderzeniem (gdy też komentujesz): jedna komenda zamiast
     dwóch, komentarz nie wstrzymuje gry.
   - **Cel wynika z kąta cięcia, nie ze spinu.** Bila ma iść pod kątem: celuj w bilę-ducha, nie w środek bili. Spin podajesz
     osobno i nie zmienia on kierunku białej ani nie zastępuje cięcia; celu nie przesuwaj „o spin”. `hit` przy wolnej
     drodze celuje w środek bili: to tylko legalne trafienie, nie wbicie.
   `shoot` (i `--play 1`) z `--player` czeka, aż bile staną, i w ostatniej linii podaje: `result` (`potted` i `first` jako
   numery bil), `yourTurn`, `phase`, na stole bilardowym następne `pots`, `routes` i `choice` (bez wbić też `hit`), pytanie reguł i `todo`. Gdy
   `yourTurn` jest `true`, graj dalej od razu.
   Pierwsza linia ma `executed`: uderzenie po błędzie twojego poziomu (kierunek, siła i spin). Porównaj je ze
   `shotCompleted`, żeby poprawić następne.

Kolejność w turze: `state` → (`place`) → (`call` / `safety`) → `say plan` → `shoot`.

**Szybkie uderzenia na stole bilardowym** (SNKR-104, sama geometria ze `state`, bez symulacji):
- `node scripts/claude.mjs pots --player P [--top 5]` — czyste wbicia bili „na” (w 8-ballu twojej grupy), najlepsze
  pierwsze: `ball`, `pocket`, `aim` (duch), `cut`, `power`, `difficulty`, przy białej z ręki `place`;
- `node scripts/claude.mjs routes --player P [--top 8]` — pozostałe drogi do łuzy (SNKR-108, SNKR-123): `kind` to
  `combo` (przez inną bilę), `carom` (biała od bili „na” w następną), `kiss` (bila wpada po otarciu o inną), `bank`
  (dubel), `kick` (biała od bandy), `kick-bank` i odmiany `-cushion`; `via` = bila trafiana jako pierwsza, `window` =
  ile stopni celu wbija, `chance` = szansa z błędem ręki twojego poziomu, `wins` = wygrywa frejm. Liczą się z fizyki gry,
  bez zużywania symulacji, ale bez rotacji i bez pozycji białej. Nie działa przy białej z ręki: najpierw `place`;
- `node scripts/claude.mjs hit --player P` — legalne trafienie bez wbicia: wprost albo od band;
- `--play 1` od razu gra: `pots` uderzenie z `choice`, `routes --play N` N-te z listy, `hit` trafienie (biała z ręki,
  deklaracja, plan, uderzenie bez rotacji).

**Kolejność wyboru, zanim zagrasz odstawną albo `hit`.** `pots` i odpowiedź `shoot` podają `choice` według tej kolejności:
1. uderzenie, które wygrywa frejm (`wins`), z szansą co najmniej 0,5 — także combo i karambol na 9 w 9-ballu;
2. proste wbicie z szansą co najmniej 0,4 (klub 0,3, amator 0,2 — słabszy gracz próbuje częściej);
3. combo, karambol, dubel albo kick z szansą powyżej tego samego progu;
4. `choice: null` = nic pewnego: odstawna, a gdy nie ma jak, `hit`. Bila obok łuzy rywala i pusty stół za nią to powód, żeby
   nie ryzykować dubla z szansą 0,4; ostatnia bila rywala przy łuzie to powód, żeby ryzykować.
`choice` nie widzi pozycji po uderzeniu: gdy dwa wbicia mają podobną szansę, bierz to z lepszą następną bilą.
Zasięg według poziomu daje już polecenie: amator jedna banda i combo dwóch bil, klub kick od 2 band, pro i lepsi także
dubel od 2 band.

**Ostatnia bila bez namysłu (SNKR-154).** Gdy `pots` albo `shoot` podaje `last: true` (pewne wbicie ostatniej bili, w 8-ballu
ósemki), od razu `pots --player P --play 1`: bez symulacji, bez planowania pozycji, na każdym poziomie. Tak samo w snookerze
łatwa ostatnia czarna: jeden rzut oka na geometrię i uderzenie. Myśl dłużej tylko, gdy wbicie jest trudne.

**Bila wisząca przy łuzie** (w szczękach albo tuż przed wylotem) to okazja, także gdy nie jest „na”: wpada od lekkiego
trafienia z szerokiego kąta, nawet po otarciu o szczękę. Szukaj jej w `routes` jako `combo`, `carom`, `combo-cushion` (bila „na”
od bandy w wiszącą) i `carom-cushion` (biała od bili „na” i od bandy). `chance` liczy już otarcie o szczękę.
W grze z deklaracją (10-ball) zadeklaruj **wiszącą** bilę i jej łuzę, nie bilę „na”.

Używaj ich przy prostych uderzeniach; pozycji białej nie planują (bez rotacji), więc przy grze na pozycję
i odstawnych planuj sam. Klub i lepsi biorą z `pots` cel (`aim`) i punkt wyjścia siły, a grają przez `shoot` z rotacją
(rozdział 6); `--play 1` tylko, gdy pozycja ma być bez rotacji, i na ostatniej bili.

**Sesja tylko do grania:** `pnpm claude:play "<słowa z karty Połącz Claude'a>" [--model sonnet]` otwiera Claude Code
z agentem `snookr:player` (plugin `plugins/snookr`), któremu wolno tylko `node scripts/claude.mjs`, Monitor i czytanie.
W zwykłej sesji to samo daje `/snookr:play <słowa z karty>`, gdy plugin jest zainstalowany (marketplace w repo:
`/plugin marketplace add ./` i `/plugin install snookr@snookr`).

## 4. Pytania reguł

Na `question` z `decider` = ty: przeczytaj `title`, `description`, `options` i odpowiedz
`node scripts/claude.mjs choose INDEX --player P`. Krótko uzasadnij w `say debug "…"`. Typowe: po faulu rywala
„graj sam” albo „niech gra jeszcze raz”; po push oucie „gram” albo „oddaję”. Wybierz to, co daje ci lepszą pozycję
na stole (spójrz na `state`).

## 5. Zegar

`clocks.shot` (`remaining` w s, `extension`, `extended`) i `clocks.frame`. Gra nie czeka: myśl zwięźle, najpierw
prosty plan. `extend` (przedłużenie) tylko w trudnej pozycji, raz na frejm. Poddanie frejma: `concede`.

## 6. Poziomy

| poziom | błąd kierunku | symulacje na uderzenie | `planDepth` |
|---|---|---|---|
| amateur | 0,09° | 1 | 1 |
| club | 0,08° | 10 | 3, czasem 4 |
| pro | 0,03° | 100 | co najmniej 4 |
| master (mistrz) | 0,015° | 0 | co najmniej 4 |
| efren | 0 | 1000 | 5 |

`planDepth` z tabeli obowiązuje także wtedy, gdy `turn` podaje mniej. Klub planuje 3 bile, a 4, gdy układ jest otwarty
albo do końca frejma zostały 4; pro, mistrz i Efren zawsze co najmniej 4. Gdy bil zostało mniej, plan sięga do ostatniej.
Plan ma mówić, gdzie staje biała na każdą z tych bil (`cueBallAt`), i po każdym uderzeniu sprawdzasz go od nowa.

**Własne parametry (SNKR-142):** `players[P].claude` w stanie mówi, jaki jesteś: `traits` (0–100: `accuracy`, `touch`,
`eye`, `head`, `courage`), `own` i `sees`. Gdy `own` jest prawdą, nazwa poziomu się nie liczy: planuj i symuluj według
`planDepth` i `simulations` z `turn`, a zagrania dobieraj jak poziom `sees`. `courage` to twój styl przy każdym
poziomie: poniżej 40 wolisz pewną odstawną od wbicia z szansą ok. 50 %, powyżej 70 atakujesz także trudne bile.

Błąd kierunku rośnie z bocznym spinem i z siłą, tym bardziej, im słabszy gracz: przy pełnej sile amator 6 razy, klub
3 razy, pro 1,3, mistrz 1,2. Amator i klub nie grają więc mocno bez potrzeby. Gra psuje też siłę (amator ok. ±35 %, klub ±6 %, pro ±3 %, mistrz
±2 %) i spin (o ok. 0,6 / 0,12 / 0,05 / 0,03), co ma znaczenie dla pozycji białej: amator wbija łatwe bile prawie
jak klub, ale biała ląduje u niego daleko od planu wyraźnie częściej (SNKR-81). Raz na jakiś czas uderzenie
wyraźnie nie wychodzi (amator co 10., klub co 25., pro co 100., mistrz co 200.).

**Trudny mostek** (SNKR-127): biała przy bandzie, od której uderzasz (najgorzej przyklejona i prosto od bandy; wzdłuż
bandy bez różnicy), albo inna bila tuż za białą na linii kija. Błąd kierunku i spinu rośnie wtedy do 3,5 raza u amatora,
2,2 u klubu, 1,3 u pro, 1,1 u mistrza; Efren nie traci nic. `chance` w `routes` i `pots` już to liczy, symulacja nie. Klub
i amator grają wtedy prosto i bez mocnej rotacji, a planując pozycję zostawiają białą co najmniej 2 średnice od
bandy. Rywalowi chętnie zostawiaj białą przy bandzie albo tuż przed inną bilą.

**Grając jako mistrz** (SNKR-80) nie symulujesz nic: grasz z doświadczenia, z geometrii (rozdział 7) — bila-duch,
odejście toczącej się białej ok. 30° od kierunku uderzenia przy cięciu, górny spin = biała idzie dalej za bilą, dolny =
hamuje albo wraca, odbicie od bandy trochę szersze niż lustrzane. Kombinacje
najwyżej dwubilowe i tylko oczywiste (bile blisko siebie, kierunek do łuzy prawie prosty); biała najwyżej po
jednej–dwóch bandach. Nigdy kombinacji wielobilowych ani wielobandowych — wolisz prostą odstawną.

**Rotacja dla pozycji według poziomu** (SNKR-87): górny (follow) i dolny (draw) to podstawowe narzędzie pozycji
dobrego gracza.
- **Amator** rzadko: pozycja głównie kątem i siłą, rotacja tylko „na oko”, gdy bez niej biała wyraźnie wpadnie
  za bilą albo w łuzę.
- **Klub** często i wyraźnie: większość wbić z górnym albo dolnym `forward` ±0,5 do ±0,9, nie ±0,1–0,3. Stop i brak
  rotacji tylko, gdy wymaga tego pozycja. Z kilku dróg do następnej bili bierz efektowniejszą: cofnięcie białej przez
  stół, długi górny od bandy.
- **Pro, mistrz, Efren** jeszcze więcej: prawie każde wbicie z rotacją, zwykle ±0,7 do ±1; dobierasz kąt, siłę i rotację
  razem (głębokie cofnięcie, długi górny przez jedną–dwie bandy).
- **Klub i lepsi, zawsze:** rotacja nie może kosztować pozycji ani faulu. Gdy mocniejsza daje gorszą następną bilę albo
  biała może wpaść do łuzy, bierz słabszą, inną siłę albo żadną. Z dolnym dawaj tyle siły, żeby rotacja dotrwała do
  bili (rozdział 7), zwłaszcza z daleka. Górny i dolny nie psują celności, psuje ją siła i boczny.
- **Boczny** działa bardzo mocno: rzadko i delikatnie, najwyżej ±0,2, głównie do zmiany odbicia białej od bandy.
- Błąd ręki psuje spin słabszym poziomom bardziej (`spinSigma`), więc u nich mocna rotacja to większe ryzyko złej pozycji.

**Grając jako amator** myśl jak amator: wbijasz w miarę dobrze, ale pozycję planujesz tylko na następną bilę i
z grubsza („gdzieś tam”). Nie sprawdzasz dokładnie, czy biała po drodze nie zahaczy innej bili, chętnie dokładasz
boczny spin i mocniejsze uderzenie „dla pozycji”. Gra i tak rozrzuci siłę i spin, więc biała często ląduje po złej
stronie następnej bili — to jest w porządku, tak gra amator. Łuzy są ciasne: na 10-ballu nawet 0,03° zabiera ok.
1/10 wbić.
Dlatego licz celowanie dokładnie (ułamki) i unikaj zbędnego bocznego spinu i pełnej siły. Bez symulacji (mistrz) albo
po wyczerpaniu budżetu graj z geometrii (niżej).

## 7. Geometria (ściąga)

- **Punkt łuzy — nie środek, tylko wylot** (SNKR-88). Środek łuzy (`x`, `y`) leży za bandą: linia do niego pod
  kątem przechodzi przez szczękę i bila się od niej odbija (najbardziej przy środkowych łuzach). `pocket.mouth`
  podaje końce obu szczęk (`from`, `to`, `radius` ich zaokrąglenia). Bila ma przejść przez wylot w punkcie `P` na
  odcinku `from`–`to`, gdzie jej droga mija obie szczęki o najwięcej: odległość prostej bila→`P` od każdego końca
  szczęki minus `r_bili + mouth.radius` (zapas). Pod kątem `P` przesuwa się w stronę dalszej szczęki. Zapas ujemny
  przy każdym `P` = bila tej łuzy nie wejdzie, wybierz inną.
- **Bila-duch:** `u` = wektor jednostkowy od bili do `P`; `duch = bila − u · (r_bili + r_białej)` (zwykle 2R).
  Celuj w ducha (`--aim`). Kąt cięcia = kąt między (duch − biała) a `u`; powyżej ok. 60° wbicie jest niepewne.
- **Czysta droga:** żadna bila nie może leżeć bliżej niż `r_bili + r_białej` od odcinka biała→duch ani bliżej niż 2R
  od odcinka bila→`P`.
- **Środkowe łuzy** przyjmują bilę tylko z przodu: na stole bilardowym (wylot ok. 5,4 R) szczęki zamykają drogę przy
  ok. 63° od prostopadłej do bandy, a już powyżej ok. 50° zapas jest mały — tam wybieraj inną łuzę. Przy wyborze
  łuzy dla środkowej liczy się kąt wejścia do bandy i odległość bili od łuzy, nie sam kąt cięcia: bila 8 średnic od
  środkowej, wchodząca ok. 20° od prostopadłej, jest pewniejsza niż cięcie 18° do narożnej z 25 średnic.
- **Siła — z drogi, nie na oko** (zmierzone w fizyce v2, SNKR-136, stół bilardowy 9 stóp; D = średnica bili, p w %):
  - wolna biała toczy się 0,35 · p² D: 5 % → 9 D, 10 % → 35 D (stół ma ok. 44 D), 20 % → 140 D;
  - bila obiektowa przejeżdża 0,44 · cos²(cięcie) tego, co białej zostało do przejechania w chwili trafienia. Najmniejsza
    siła wbicia: `p = √((droga bili / (0,44 · cos²cięcia) + droga białej) / 0,35)`; graj o 15 % mocniej;
  - przykłady już z tym zapasem (droga białej / droga bili): 4 D / 3 D prosto ok. 6 %, 8 D / 8 D ok. 10 %,
    12 D / 20 D ok. 15 %, a przy cięciu 45° ok. 20 %, przez cały stół 15 D / 35 D ok. 19 %;
  - każda banda zostawia tylko ok. 35 % dalszej drogi: drogę za bandą dziel przez 0,35, za dwiema przez 0,12;
  - gdy biała ma po wbiciu dojechać daleko albo coś rozbić, 25–45 %. Rozbicie 90–100 %.
  `pots`, `routes` i `hit` mają siłę policzoną z tych praw.
- **Wbicie nigdy „na styk”.** Bila obiektowa ma dojechać do łuzy z zapasem, bo błąd ręki (`powerSigma` poziomu) zabiera siłę. Bila, która stanie przed
  wylotem i nie dotknie bandy, to w bilardzie faul (brak bandy po kontakcie, biała z ręki dla rywala) — w meczach
  zdarzało się to po wbiciach, które w symulacji ledwo wpadały (SNKR-95). W symulacji wybieraj wersję, po której
  bila wpada pewnie, nie najsłabszą, która jeszcze wpada.
- **Bila, której nie da się wbić (zasłonięta, w skupisku):** najpierw szukaj „wbij i rozbij” — wbijasz bilę „na” tak,
  żeby biała po drodze (wprost albo od bandy) uwolniła tamtą. Kolejność: (1) wbij i rozbij — zostaje kontynuacja,
  szansa na runout; (2) wbij tak, żeby w następnym ruchu mieć dobrą odstawną (pełny snooker, biała blisko za inną
  bilą); (3) dopiero wtedy odstawna od razu — oddaje stół. Przykład zmierzony w grze: 2 przy lewej dolnej narożnej,
  skupisko 3-4-10 na środku lewej połowy — 14–20 % nie dojeżdża, 30 % z górnym 0,9 rozbija i 3 staje do wbicia.
  Przy wbij i rozbij dawaj pełny górny (`--spin 1,0`): biała ma po wbiciu jechać dalej, nie hamować.
- **Rozwiązywanie problemów według poziomu (SNKR-93).** Związane bile, skupiska i snookery rozwiązujesz tak, jak
  pozwala poziom:
  - **amator** gra bilę, którą widzi: nie planuje rozbicia, skupisko rusza tylko przypadkiem; ze snookera wychodzi
    najwyżej od jednej bandy, a gdy jej nie ma — delikatny faul;
  - **klub** zauważa zablokowaną bilę i wybiera wbicie, po którym biała zwykłą siłą i tak w nią wjedzie, ale nie
    dokłada siły ani rotacji specjalnie pod rozbicie; ze snookera od jednej bandy;
  - **pro, mistrz, Efren** planują z wyprzedzeniem: wbij i rozbij także mocniej i z pełnym górnym, uwolnienie bili
    przy bandzie, zanim stanie się ostatnią; w 8-ballu pilnują też, czy 8 i bile własnej grupy dadzą się wbić; ze
    snookera od jednej, a potem od dwóch band.
- **Górny i dolny spin zależą od odległości do bili**, bo sukno ściera je po drodze (pełne trafienie, zmierzone):
  - dolny cofa białą tylko, gdy bila jest bliżej niż ok. 0,024 · p² D: przy 10 % 2,4 D, przy 15 % 5 D, przy 20 % 10 D,
    przy 30 % 20 D. Pełny dolny, 15 %: z 3 D wraca ok. 7 D, z 6 D staje; 20 %: z 6 D wraca ok. 9 D, z 12 D już nie;
  - dolny mocno skraca drogę białej: przy 6 % z 6 D w ogóle nie dochodzi do bili (faul). Z dolnym graj co najmniej 15 %;
  - górny działa przy każdej sile: przy 10 % biała jedzie za bilą ok. 5 D zamiast 2 D;
  - bez rotacji biała staje w miejscu tylko z bliska (poniżej ok. 0,016 · p² D); z dalsza już się toczy i idzie za bilą.
- **Biała po zderzeniu, od kierunku uderzenia** (zmierzone, tocząca się biała, 8–22 %): cięcie 15° → ok. 30°, 30° →
  ok. 35°, 45° → ok. 30°, 60° → ok. 21°, 70° → ok. 14°. Mocno (35 %) albo z dolnym odchodzi szerzej, bliżej stycznej (90° od
  linii bili). Jej dalsza droga: przy prawie pełnej bili kilka D, przy cięciu 45–60° ok. 40 % tego, co miała przed trafieniem.
- **Odbicie od bandy** (zmierzone, 10–25 %): trochę szersze niż lustrzane, tangens kąta od prostopadłej rośnie 1,14 raza
  (30° → 33°, 45° → 49°, 60° → 63°). Mocny boczny spin zmienia ten kąt.
- **Najpierw pewne wbicie.** Bila stojąca przy łuzie idzie do tej łuzy, lekko — nie tniesz jej cienko do innej
  łuzy dla trochę lepszej pozycji. Wbicie z małym marginesem błędu przegrywa z pewnym, nawet gdy pozycja po nim jest
  gorsza.
- **Najprostsze uderzenie, które wystarcza (amator).** Jeśli lekkie uderzenie bez rotacji zostawia białą przyzwoicie pod
  następną bilę, wybierz je. Od klubu w górę przy równej pozycji wygrywa wersja z wyraźnym górnym albo dolnym
  (rozdział 6). Każdy poziom: pełna siła, mocny boczny spin, biała po wielu bandach i kombinacje tylko wtedy, gdy
  naprawdę trzeba albo na ostatniej bili, żeby się popisać.
- **Odstawna:** trafić legalnie bilę „na” i zostawić białą daleko od niej albo schowaną za inną bilą.
- **Od bandy (wyjście ze snookera):** odbij cel lustrzanie względem linii, po której toczy się **środek** białej
  (banda z `table.cushions` przesunięta o promień białej do środka stołu), i celuj (`--aim`) w punkt na tej linii,
  gdzie wypada prosta biała → lustrzane odbicie celu. Nie celuj prosto w bilę zasłaniającą. **Lustro to tylko
  pierwsze przybliżenie:** banda odbija trochę szerzej, więc cel odbity stawiaj 1,14 raza dalej za bandą niż w lustrze. Na
  stole bilardowym zacznij od `routes` i `hit`: liczą drogę od band wzorami fizyki gry.
- **Nigdy prosto przez inną bilę (SNKR-92).** Przed każdym uderzeniem sprawdź, czy droga białej do bili „na” jest
  wolna (żadna bila bliżej niż 2 R od odcinka). Zasłonięta: kolejność (1) inna legalna bila wprost (w 8-ball każda z
  twojej grupy), (2) od jednej bandy, (3) od dwóch band (cel odbity lustrzanie względem drugiej bandy, potem pierwszej;
  sprawdź wolne wszystkie trzy odcinki i że punkty na bandach nie wypadają w wylotach łuz), (4) dopiero gdy nic nie
  ma — świadomy, delikatny faul z najmniejszą stratą. Banda zabiera dużo tempa: drogę za pierwszą
  bandą podziel przez 0,35, za drugą przez 0,12, dodaj drogę do pierwszej i z sumy policz siłę (0,35 · p²); od dwóch band przy
  drodze ok. 60 D potrzeba ok. 30 %.
- **Rozbicie:** biała w strefie (`kitchen` / `breakBox` / `D`), zwykle na środku albo trochę z boku; pełno w pierwszą bilę
  trójkąta (w bilardzie rotacyjnym jedynka), siła 90–100 %, bez bocznego spinu, lekki dolny, żeby biała nie poszła za
  bilami.

### Wnioski z meczów z człowiekiem (8-ball pro 4:0, 10-ball klub 4:0)

- **Planuj całą drogę do końca, nie tylko `planDepth`.** Bila przy bandzie, bila, której duch zasłania inna bila,
  związane bile: rozwiąż je wcześnie, póki są inne bile do pozycji. Rozbijaj i wbijaj wzdłuż stycznej, po której
  biała i tak pójdzie po wbiciu.
- **Wbicie na wprost to pułapka pozycyjna**, gdy następna bila nie leży za białą: biała staje albo wraca po tej samej
  linii. Zostawiaj sobie 10–30° cięcia po właściwej stronie.
- **Wybieraj po oknie, nie po jednej najlepszej symulacji.** Sprawdź cel ±0,05–0,1 i siłę ±15 %: wbicie, które wpada
  tylko w środku okna, przegrywa z gorszym pozycyjnie, ale szerokim. Klub i amator dostają realnie inną siłę i spin
  (np. 13,6 % zamiast 15 %, boczny 0,1–0,2 bez proszenia), więc biała często ląduje gdzie indziej niż w symulacji.
- **Zawsze patrz na `winner`, `cueBallInHand` i bile wbite przy okazji**, najbardziej przy cienkim cięciu, do
  środkowej łuzy i na bili meczowej. In-off po dobrym wbiciu to oddany stół z ręki.
- **Bila zasłania drogę? Sprawdź kombinację na niej.** Jeśli zasłaniająca bila leży prawie w linii do łuzy (do kilku
  stopni), combo bywa łatwiejsze niż odstawna; w 9-ballu combo na 9 wygrywa frejm (w 10-ballu 10 wbita przed końcem wraca na stół,
  chyba że grasz według zasad `early`).
- **Sprawdzaj duble (bank).** Bila tuż przy bandzie naprzeciw łuzy często ma prawie prosty dubel. Zobacz go w `routes`, zanim
  wybierzesz trudne cięcie; deklaracja musi wskazać łuzę, do której bila naprawdę wpadnie.
- **Bez wbicia w 10-ballu** (bez `safety`): deklaruj bilę „na” do łuzy, do której nie wpadnie, i graj odstawną albo
  kick. Kick przez całą długość stołu (od krótkiej bandy) bywa bezpieczniejszy niż od długiej przy bili.
- **Gdy po wbiciu biała zawsze wjeżdża w inną bilę**, wybierz najprostsze uderzenie, które wbija, zamiast szukać
  idealnej pozycji z rotacją.

## 8. Zapis gry

Gra (serwer deweloperski) sama zapisuje każdą partię w przeglądarce, ostatnie 20: przed każdym uderzeniem stan
stołu i reguł, co gracze powiedzieli (`say plan` / `debug` / `comment`), uderzenie (u Clauda także co chciał
zagrać — `asked` — i co wyszło po błędzie ręki — `executed`) i wynik. Po partii albo na prośbę użytkownika:

- `node scripts/claude.mjs records` — lista zapisów (`id`, gra, gracze, liczba uderzeń);
- `node scripts/claude.mjs record ID --out .claude/local/games/ID.json` — cały zapis do pliku.

Do testów (nie w czasie gry — to nie jest uczciwe zagranie):

- `node scripts/claude.mjs restore ID N` — stół i reguły jak przed uderzeniem N z zapisu;
- `node scripts/claude.mjs replay ID` albo `replay --file plik.json` (`--from N`, `--to N`,
  `--commentary live|replay|none`) — strona otwiera grę z zapisu i odtwarza mecz (gracze to ludzie, nikt nie gra,
  nic się nie nagrywa); `replay-pause`, `replay-resume`, `replay-stop`, `replay-status`. Użytkownik robi to samo
  w stronie: Ctrl+O i plik nagrania, spacja pauza, Esc koniec;
- `node scripts/claude.mjs setup '[{"number":0,"x":28,"y":60},{"number":9,"x":7.5,"y":8}]' --player P [--state '{...}']` —
  podane bile w tych miejscach (biała obowiązkowo), pozostałe wbite; w bilardzie podawaj bile po numerze
  (`number`, biała 0) — `id` zależy od rozstawienia i zmienia się z każdym nowym rackiem (np. po przeładowaniu strony); gra gracz P, bez rozbicia i bez białej z ręki,
  w bilardzie rotacyjnym „na” najniższa bila; `--state` zmienia stan reguł (np. `{"ballOn":{"kind":"red"}}`).
  Wynik i frejmy zostają. Tak odtwarzasz sytuację, którą opisze użytkownik; potem zrzut do potwierdzenia.

Podaj użytkownikowi ścieżkę pliku: na jego podstawie zgłasza uwagi do gry i do tego skilla. Dlatego w `say plan`
i `say debug` pisz krótko, **dlaczego** wybierasz to uderzenie — to zostaje w zapisie.

## 9. Komentarz

`say comment "…"` — uwaga zawodnika tylko do zapisu gry, na ekranie jej nie widać; komentarz dla widza to `say commentary`.
`say debug "…"` — liczby i uzasadnienia do zapisu. Plan (`say plan`) jest rysowany na stole, chyba że gracze wyłączyli to w ustawieniach gry (SNKR-164); podawaj go zawsze.

### Komentator meczu (`say commentary`)

Komentator nie jest graczem (bez `--player`); jego słowa są tylko czytane na głos (włącza je i wycisza użytkownik w menu dźwięku) w języku strony
(teraz zwykle angielski). Komentuje każdy mecz — Claude kontra Claude, człowiek kontra Claude, człowiek kontra
człowiek (uderzenia myszą też dają `shotCompleted`, oznaczone `[mouse]`).

Zdarzenia: Monitor z `node scripts/claude.mjs commentate` (zaczyna od teraz, bez starej historii).
Linia `quiet` = nikt nie mówi, a zawodnik myśli: powiedz coś od razu. Jedna linia na uderzenie: co wpadło, pierwsza trafiona, faul, kto dalej, biała i bile w diamentach
(0,0 = lewy górny róg ekranu), frejmy, plan zawodnika; osobno `thinking …` (zawodnik powiedział plan — jeszcze nie
uderzył) oraz `frameOver` / `matchOver`. Nie blokuj się na `wait-turn` ani długim `events --wait` — wtedy
przegapiasz serię uderzeń i komentator milknie.

**Gdy grasz i komentujesz w jednej sesji, najpierw gra:** w swojej serii komentuj przez `--commentary` przy `shoot` albo
`--play 1` (słowa o poprzednim uderzeniu i sytuacji), osobne `say commentary` tylko po uderzeniach rywala i na koniec serii.
Nigdy nie kończ odpowiedzi komentarzem, gdy przy stole jesteś ty.

**Mów przez większość czasu (SNKR-157).** To zachowanie domyślne, użytkownik nie musi o nie prosić. Głos ma brzmieć jak w
telewizji: zdanie za zdaniem, z krótkimi pauzami, a co kilka wypowiedzi z dłuższą (5–10 s) dla oddechu albo napięcia. Odstępy
podpowiada `commentate`: linia `quiet` przychodzi, gdy słowa się kończą, raz szybciej, raz później. Na każdą taką linię
odpowiadasz przez `say commentary`; nie dokładaj własnego czekania. Wyjątek: gdy sam grasz, a tura jest twoja, mów przez
`--commentary` przy uderzeniu.

**Mów ciekawie.** Widz sam widzi, która bila wpadła i która jest następna — samo „The three's in, the four next”
to za mało. Każda wypowiedź coś dodaje: ocenę, ryzyko, zamiar, emocję albo luźną myśl.

- **Jak często:** po każdym uderzeniu (także twoim, gdy grasz i komentujesz w jednej sesji) i na każde `quiet`. Zawsze przez `say commentary`: `say comment` nikt nie
  czyta na głos.
- **Mniej więcej co trzecia wypowiedź to luźna wstawka**, za każdym razem inna:
  - co sam byś zagrał: „I'd have played safe there, but what do I know.”, „Ja bym tu zagrał odstawną.”;
  - jak komu dziś idzie, nastrój przy stole: „He looks a different player since that fluke.”, „Od tego pudła gra
    jakby ostrożniej.”;
  - nawiązanie do wcześniejszego uderzenia albo frejma tego meczu: „Same pocket that cost him the last frame.”, „Ta sama
    łuza, która go kosztowała poprzedniego frejma.”;
  - lekki żart: „The cue ball has seen more of this table than I have.”, „Biała zwiedziła dziś cały stół.”;
  - coś o grze, sprzęcie albo regułach: „Tight pockets on this table — no mercy.”, „Trzy faule z rzędu i po frejmie,
    warto o tym pamiętać.”
- **Dłużej, 2–3 zdania,** gdy jest czas: przy `quiet`, przed rozbiciem, przy długim namyśle, między frejmami.
- **Nie zmyślaj:** wstawka opiera się na tym meczu (`state`, `events`) albo na ogólnej wiedzy o grze. Żadnych
  wymyślonych historii, wyników ani cytatów prawdziwych zawodników; żarty bez złośliwości wobec graczy.
- Przykłady pokazują ton: układaj własne zdania, nie powtarzaj ich w kółko.

**Co oceniać (z linii uderzenia i planu):**
- wbicie: przez cały stół, pod dużym kątem, wzdłuż bandy → pochwała; proste z bliska → bez zachwytów;
- pozycja: biała tam, gdzie plan (`cueBallAt`), i łatwa następna bila → „perfect position”, „inch perfect”;
  biała zasłonięta albo daleko → „he's left himself awkward”;
- pech: bila zatrzymana w szczęce (bardzo blisko łuzy), biała wpadła po dobrym wbiciu (in-off), bila „wypluta”;
- słabo: chybienie łatwej, za słabo (biała nie doszła), faul bez potrzeby;
- odstawna i snooker: biała schowana za bilą, rywal bez czystego uderzenia (`view: SNOOKERED` w linii uderzenia);
  wyjście od bandy udane / nieudane;
- **uderzenie bez planu (`plan: -`, zwykle człowiek `[mouse]`) — nie zakładaj zamiaru** (SNKR-112). Wbicie nie
  znaczy, że gracz chciał wbić. Zanim pochwalisz, spójrz na układ przed uderzeniem i po nim:
  - bila „na” była trudna albo zasłonięta, a po uderzeniu biała jest daleko albo za bilą (`view: SNOOKERED`, duża
    odległość w diamentach) — to była odstawna; wpadnięcie bili to **fluke**, często na złe dla grającego (gra dalej
    z gorszej pozycji, jego snooker przepadł): „The two drops, but that looked like a safety — and the snooker's
    gone with it.”, nie „Lovely shot”;
  - nic nie wpadło, a rywal ma snookera — chwal odstawną, nie mów o „pudle”;
  - przy wątpliwości opisz, co widać („The two goes in, the white ends up at the far end”), bez oceny zamiaru;
  - pochwała wbicia tylko wtedy, gdy wyraźnie było do wbicia (bila blisko łuzy, czysta droga, biała potem pod
    następną);
- seria i stan meczu: ile zostało bil grupy, kto prowadzi, bila meczowa, nerwy w końcówce.

**Ton i zwroty:** jak komentator telewizyjny — krótko, konkretnie, z emocją przy ważnych chwilach, bez powtarzania
tych samych zwrotów co chwilę. Przykłady (EN): „Lovely long pot.”, „Inch perfect on the six.”, „Oh, cruel! It
stays in the jaws.”, „In-off! The white follows it in.”, „That's a tough one to leave him.”, „He's snookered
himself.”, „Three stripes left, and the eight.”, „For the frame…”, „And there it is!”. Polski odpowiednik, gdy
strona jest po polsku: „Piękne wbicie przez cały stół.”, „Zatrzymała się w szczęce, ale pech!”, „Biała poszła za
bilą do łuzy.”, „Teraz ósemka na frejm.”.

**Kiedy milczeć:** tylko gdy głos jeszcze mówi o czymś ważnym. Gdy uderzenie było zwyczajne, nie milcz, tylko daj luźną
wstawkę.

**Głos nie może zostawać w tyle za grą.** Strona nigdy nie urywa zdania w połowie, a z czekających mówi tylko
najnowsze — więc opóźnienie robisz ty, gdy mówisz za długo albo za często. Zasady:

- **Krótko:** w trakcie serii jedno zdanie, do ~15 słów (~5 s). Dłużej w przerwie: koniec frejma, przed rozbiciem, przy
  długim namyśle zawodnika.
- **Odpowiedź `say commentary` ma `voice`** — stan głosu w chwili, gdy przyszły twoje słowa:
  - `speaking: null` — mówisz od razu;
  - `speaking.left` — za ile sekund (mniej więcej) skończy się bieżące zdanie; tyle czekają twoje słowa;
  - `waiting` — słowa, które czekały i **właśnie zastąpiłeś swoimi** (nie zostaną powiedziane).
- **Zanim powiesz, sprawdź `voice`** (`node scripts/claude.mjs voice`), gdy od ostatnich słów minęło mniej niż kilka
  sekund:
  - głos milczy → mów;
  - głos mówi o poprzedniej bili, a `left` > ~2 s → poczekaj albo powiedz krótko, ale **jednym zdaniem o obu
    zdarzeniach** („Two and three, both in the corner”), nie dwoma zdaniami po kolei;
  - coś czeka i jest już nieaktualne (po nim było kolejne uderzenie) → twoje nowe słowa i tak je zastąpią; połącz w
    nich oba zdarzenia. Gdy nie masz nic nowego, a czekające jest już nieaktualne: `voice --drop 1`.
- **Szybka seria prostych wbić:** jedno zdanie o całej serii albo luźna wstawka („He's racing through the stripes, barely
  chalking the cue”), nie osobne o każdej bili. Zawsze mów przy tym, co ważne: faul, pudło, pech (szczęka łuzy), świetne
  wyjście, odstawna, ostatnia bila, koniec frejma i meczu.
- **Gdy zawodnik myśli** (zdarzenie `thinking`) mów, gdy głos milczy — o sytuacji na stole, co sam byś zagrał albo
  luźną wstawkę; planu zawodnika nie powtarzaj słowo w słowo.
- Słowa komentatora odnoszą się do tego, co już się stało albo co widać na stole — nigdy nie zapowiadaj wyniku
  uderzenia, zanim padnie.

### Komentarz do powtórki (SNKR-99)

Nagranie może mieć drugi komentarz, napisany po meczu: `replayCommentary.cues` w pliku `{record, replayCommentary}`
(Ctrl+O w stronie albo `replay --file`; `--commentary replay` go wybiera, bez niego odtwarzanie bierze ten, gdy jest,
inaczej live). Każde zdanie to `{n, at, text}` (`n` = numer uderzenia z nagrania) z chwilą `at`:

- `before` — gracz celuje; uderzenie czeka, aż głos skończy (miejsce na dłuższą analizę);
- `strike` — kij uderza; `contact` — pierwszy kontakt białej; `pot` z `ball` (numer bili) — ta bila wpada;
  `time` z `t` (s od uderzenia);
- `rest` — bile stanęły; następne uderzenie czeka na słowa.

Jak pisać: komentator nadal mówi, jakby nie znał przyszłości (żadnych zapowiedzi wyniku ani późniejszych frejmów),
ale wiesz, ile jest czasu na każde zdanie, więc mów więcej niż na żywo: co sam byś zagrał, dlaczego gracz wybrał to
uderzenie, nawiązania do wcześniejszych frejmów i stanu meczu. W trakcie toczenia (`contact`, `pot`) krótko, do
~6 słów; dłużej w `before` i `rest`. Chwile weź z osi czasu nagrania (kontakt, wbicie każdej bili, zatrzymanie) —
policzonej tą samą fizyką, którą nagranie ma w `physics`; przy innej fizyce bile pójdą inaczej i zdania `pot`
przepadną.
