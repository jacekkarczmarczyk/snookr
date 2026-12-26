---
name: snookr-training
description: Praca z użytkownikiem w trybie treningu Snookr (snooker i bilard) — na stole w jego otwartym oknie ustawiasz bile, pokazujesz uderzenia, liczysz, co by było, i omawiacie zagrania oraz strategię. Użyj, gdy użytkownik mówi „ustaw układ”, „ustaw mi bile”, „przećwiczmy…”, „pokaż, jak to zagrać”, „uderz”, „co byś tu zagrał”, „co by było, gdybym…” albo chce omówić zagranie na przykładzie.
---

# Trening w Snookr

Trening (ekran startowy → gra → „Trenuj”) to stół bez meczu, reguł i wyniku. Służy użytkownikowi do ćwiczenia, a Wam obu do
pokazywania sobie przykładów i ich analizy: pojedynczych uderzeń i strategii. Ty działasz **w jego oknie**, poleceniami
`node scripts/claude-training.mjs …`. Odpowiedź to JSON w jednej linii; `{"ok":false,"error":…}` mówi, co jest nie tak.

Nie otwieraj własnego okna gry, nie steruj myszką ani przeglądarką, nie nagrywaj filmów. Mecze to inny skill (`snookr-play`).

## Połączenie

Pod stołem treningu jest okrągły przycisk z głową robota. Włącza go tylko użytkownik (na początku jest wyłączony, potem gra
pamięta). Błąd „no training is connected” albo „the user has turned Claude off”: poproś o otwarcie treningu i kliknięcie
ikonki. Działa w zainstalowanej aplikacji i na serwerze deweloperskim (`pnpm dev`, aplikacja dev z `pnpm app:dev`). Gdy ikonka
jest włączona w obu, polecenia idą do zainstalowanej; do serwera deweloperskiego trafisz z `--port 5173`. Na samym serwerze
połączone jest okno, w którym ikonkę włączono ostatnio.

## Polecenia

- `state` — gra, bile na stole (`balls`), obok stołu (`off`), łuzy, pole gry (`surface`), promień bili, czy bile się toczą.
- `place '{"balls":[{"ball":"white","x":27,"y":63},{"ball":15,"x":20,"y":49}]}'` albo `place --file plik.json` — dokładnie te
  bile na stole, reszta obok. Biała (`"white"`) jest obowiązkowa; bile bilardowe po numerze, snookerowe po nazwie (`"pink"`, `"red"` =
  którakolwiek czerwona). `"game"` (`8ball`, `9ball`, `10ball`, `straight`, `regular`…), `"table"`, `"rules"`, `"reds"` otwierają
  trening na innym stole; bez nich zostaje ten, który jest.
- `simulate --aim X,Y --power P [--spin F,S]` albo `simulate '[{"aimAt":{…},"power":20,"spin":{"forward":0.3,"side":0}}, …]'` (do 200
  uderzeń naraz) — co by się stało, na kopii bil: `course` (słowami), `potted`, `balls` po uderzeniu i `events`: wszystko po kolei. Na stole nic się nie zmienia.
  Gdy użytkownik czeka na uderzenie, o które poprosił, kij pokazuje kilka z liczonych uderzeń i drogi bil (jak w meczu; wygląd wybiera
  on w ustawieniach treningu). Dlatego licz wtedy na jego stole, w kilku krótszych porcjach.
  `--from N` liczy od bil sprzed uderzenia numer N z listy `shots`, bez ruszania stołu.
- `search '{"ball":"7","pocket":"lb","kick":2}'` — gra sama próbuje tysięcy uderzeń i podaje do 8 najlepszych, które wbijają bilę i spełniają wszystkie
  warunki (kilka sekund). **Od tego zaczynaj szukanie**; `simulate` zostaje do sprawdzania i dostrajania. Warunki, każdy można pominąć: `ball`, `pocket`,
  `through` (bile trafione przed wbiciem), `first` (pierwsza bila białej), `kick` (tyle band białej przed bilą; bez tego: wprost, a kick tylko
  gdy inaczej się nie da), `bank` (tyle band wbijanej), `kiss` (wbijana po bandzie trafia jeszcze w tę bilę: rail kiss), `also` (wpadają też), `alone` (nic więcej nie wpada),
  `apart` (`[{"ball","from","distance"}]`: po uderzeniu co najmniej tak daleko od siebie), `near` (`[{"ball","x","y","within"}]`: gdzie staje, także
  `"white"`), `minPower`, `maxPower`, `spin`. `ease` w odpowiedzi (0–1) mówi, ile małych błędów ręki uderzenie wybacza. Jednostki jak w `state`.
- `events` to przebieg uderzenia: `hit` (kto w kogo), `cushion` (bila i banda: `x0` dolna, `x1` górna, `y0` lewa, `y1` prawa), `jaw` (wcięcie łuzy), `pot` (bila i
  łuza: `lt mt rt lb mb rb`). Po tym sprawdzaj, czy strzał jest taki, jak chciano: bandy białej przed pierwszym `hit` to kick (dwie: podwójny),
  bandy bili przed jej `pot` to odbicie, `hit` dwóch kolorowych to kombinacja albo pocałunek. Czy bila się odsunęła i gdzie stanęła biała: `balls` i `state`.
- `shots [--last 5]` — ostatnie uderzenia, od najstarszego: numer, kto (`user` / `claude`), o co prosił użytkownik (`asked`, z notatką), bile przed (`before`), kierunek
  (`aimAt`), siła, rotacja, co się stało (`course`, `events`, `potted`, `balls`). Są tu też cofnięte, oprócz przerwanych w trakcie toczenia. Lista
  znika po odświeżeniu strony.
- `shoot --aim X,Y --power P [--spin F,S]` — uderzenie na stole: kij celuje, piórkuje i gra. Odpowiada, gdy bile staną. Wynik jest ten
  sam co w `simulate` (bez błędu ręki). Mysz użytkownika w tym czasie nie rusza kijem.
- `draw '6>rb' 'x 20,49'` — rysunek na stole zamiast poprzedniego; bez znaczników: znika. Gaśnie też przy uderzeniu i zmianie układu.
  Znaczniki: `6` kółko wokół bili, `6>rb` jej droga do łuzy (`lt mt rt lb mb rb`: lewa, środkowa, prawa; góra, dół), `9>rt/y0` od band
  (`x0` dolna, `x1` górna, `y0` lewa, `y1` prawa), `3+2>lt` kombinacja (3 w 2), `x 20,49` krzyżyk, `~ 24,84 13 8 0` obszar (środek, pół
  wysokości, pół szerokości, obrót). `problems` w odpowiedzi mówi, czego nie narysowano.
- `say 'słowa' [--refused]` — dymek nad stołem, do 400 znaków: co zagrałeś i czemu. `--refused`: prośby nie da się spełnić; stół wraca do użytkownika.
- `wait [--minutes 60]` — czeka, aż użytkownik kliknie „Poproś Claude'a” i „Uderz”. Gdy wskaże bilę albo łuzę i nic nie napisze, gra szuka i uderza sama,
  a `wait` czeka dalej. Odpowiedź `asked`: `ball` do wbicia, `pocket`, `through` — bile,
  które mają być trafione po drodze. `ball` albo `pocket` równe `null`: tego nie wskazał, wybór jest Twój. `note` to jego
  instrukcje słowami (jak zagrać, co jeszcze ma się stać) albo `null`. Po czasie `asked` jest `null`. To, co właśnie
  wskazuje, widać też w `state`.
- `restore` — układ sprzed uderzeń („Od nowa”).

Osie: **x rośnie w górę ekranu, y w prawo**. `power` 1–100, `spin` to górny + / dolny −, prawy + / lewy −. Geometria (bila-duch,
siła, odbicia) jest w rozdziale 7 skilla `snookr-play`.

## Zasady

- **Zacznij od `state`.** Nie zakładaj, jaka gra jest otwarta ani że bile leżą jak przedtem: użytkownik w każdej chwili może je
  przesunąć, uderzyć albo cofnąć.
- **Uważaj na jego układ.** `place` go zastępuje; wróci przez „Cofnij”, ale zmiana gry kasuje go na dobre. Gdy na
  stole coś leży, a użytkownik nie prosił o nowy układ, zapytaj.
- **Uderzaj tylko na prośbę.** „Ustaw” znaczy, że gra on; „pokaż”, „uderz”, „zagraj” — że Ty.
- **Mów na podstawie `simulate`, nie z pamięci.** Bile nazywaj numerem lub kolorem, a łuzy i bandy tak, jak widać je na ekranie
  (prawa górna, dolna długa banda), nie współrzędnymi.
- Podpowiedzi celowania włącza on w ustawieniach treningu. Pisz krótko: patrzy na stół, nie na terminal.

## Kto co robi

- **Ty ustawiasz, on gra.** Zaproponuj sytuację, z której czegoś się nauczy, i przed oddaniem sprawdź ją przez `simulate`: siatka
  celów (co 0,05–0,2°), kilka sił i rotacji. Zadanie ma się dać zagrać z rozsądnym zapasem na błąd ręki, a gdy chodzi o wybór, mieć
  więcej niż jedną sensowną drogę. Napisz cel zadania; rozwiązanie podaj po jego próbie albo gdy zapyta.
- **On ustawia, Ty grasz.** `state`, policz, powiedz jednym zdaniem, co grasz i po co, `shoot`. Gdy mówi, którą bilę, od czego
  i jak mocno, zagraj dokładnie to, nawet jeśli wybrałbyś co innego; swoje zdanie dodaj potem. Przed powtórką `restore`.
- **On wskazuje, Ty grasz.** Gdy ma prosić o uderzenia przyciskiem, uruchom `wait` w tle (`run_in_background`): skończy się, gdy poprosi.
  Policz uderzenie, które robi dokładnie to, co wskazał i co napisał w `note` (sprawdź to w `events` i `balls`; gdy nic nie wskazał: najlepsze według Ciebie), i zagraj, a potem powiedz o tym jednym zdaniem przez `say`. Do tego czasu stół
  jest zablokowany dla niego, może tylko kliknąć „Anuluj”: tuż przed `shoot` sprawdź `state` i nie graj, gdy `asked` zniknęło.
  Potem uruchom `wait` znowu. Gdy się nie da, nie graj niczego innego: napisz
  przez `say --refused`, czemu i co by pasowało. Bez `wait` gra mówi mu, że nie czekasz.
- **Omawiacie uderzenie.** To, co zagrał użytkownik, jest w `shots`; warianty licz przez `simulate --from N`. Porównaj: siła, rotacja, cel. Podaj, ile stopni błędu wybacza, gdzie staje biała i co psuje
  się najpierw. Jeśli uderzenie da się ułatwić ustawieniem (np. biała na wprost, wtedy starczy mniej siły), powiedz to.
- **Omawiacie strategię.** Ustal, czyje są bile i czyja kolej (trening tego nie wie). Porównaj 2–3 plany: szansa wbicia, co
  zostaje po uderzeniu, co po pudle, gdzie są bile kłopotliwe. Przy bili z ręki najpierw wybiera się miejsce białej: użytkownik przesuwa ją
  myszą jak każdą bilę, albo postaw ją przez `place`.
