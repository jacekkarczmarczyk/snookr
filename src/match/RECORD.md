# Zapis meczu, format 1.0

Mecz zapisuje się sam, uderzenie po uderzeniu (`GameRecorder` w `gameRecord.ts`). Powtórka nie odtwarza filmu: przed każdym
uderzeniem ustawia bile tak, jak stały, i uderza tak samo, a bile toczy fizyka gry. Dlatego zapis trzyma wszystko, od
czego zależy ich droga, i wersję fizyki.

Typy z komentarzami do pól są w `gameRecord.ts` (`GameRecord`) i `table/tableShape.ts` (`TableShape`). Ten plik opisuje
całość i mówi, kiedy zmienić wersję.

## Gdzie leży

- W przeglądarce i w aplikacji: `localStorage`, `snookr.record.<id>`, 20 ostatnich meczów.
- W aplikacji także plik `<id> <gra> <gracze>.json` w folderze powtórek: `{ info, record, commentaries }`. `info` to skrót
  dla listy (`recordInfo`), `commentaries` to komentarze napisane do powtórki. Obu można się pozbyć, `record` wystarcza.
- Powtórka przyjmuje sam `record` albo obiekt, który go zawiera (`readReplayFile`).

## Co zawiera `record`

| Pole | Znaczenie |
| --- | --- |
| `format` | wersja tego formatu, `"MAJOR.MINOR"` |
| `physics` | wersja fizyki, z którą grano, `"MAJOR.MINOR"` |
| `id`, `started` | nazwa meczu i czas rozpoczęcia (ISO) |
| `game`, `rules` | gra i odmiana reguł (`""`: podstawowe) |
| `names` | gracze |
| `tableShape` | stół, raz na mecz |
| `entries` | uderzenia po kolei |

Jednostka długości to 26,25 mm (promień bili snookerowej), początek układu leży w rogu stołu, `x` biegnie w poprzek, `y`
wzdłuż.

### Stół (`tableShape`)

- `width`, `length`: wymiary stołu z ramą.
- `boundary`: 28 punktów `[x, y, d]` dookoła stołu. `d` to odległość od punktu, w której zaczyna się łuk zaokrąglający
  róg; 0 to ostry róg.
- `pockets`: 6 łuz `[x, y, promień]`. Numer łuzy to jej miejsce na tej liście.
- `cushionNose`: wysokość krawędzi bandy nad środkiem bili, w promieniach bili.
- `balls`: promienie białej (`cue`) i pozostałych bil (`object`).

Linii i punktów na suknie tu nie ma: nie zmieniają drogi bil. Rysuje je gra, według swojego dzisiejszego stołu.

### Uderzenie (`entries[]`)

- `n`: numer od 1.
- `before`: gra przed uderzeniem (`GameSnapshot`): ustawienia meczu, gracze, wynik, stan reguł (`state`, inny w każdej
  grze) i bile. Numer (id) bili to jej miejsce na liście `balls`. Kolejność jest częścią zapisu, bo fizyka liczy bile po
  kolei; bile z numerami powtórka dopasowuje po numerach.
- `shot`: gracz, miejsce białej, jej prędkość `speed` (na krok fizyki, kroków jest 144 na sekundę), rotacja `forward`
  i `side` od −1 do 1, deklaracja `call`. Uderzenie Claude'a ma jeszcze `asked` (co chciał zagrać) i `executed` (co
  wyszło).
- `result`: wbite bile, pierwsza trafiona, punkty, komunikat reguł, zwycięzca. Do statystyk i komentarza; powtórka
  liczy uderzenie od nowa.
- `said`: co gracze i komentator powiedzieli; `by`: kto komentował (od SNKR-172, nieobowiązkowe).
- `tuning`: ustawienia fizyki stołu (`PhysicsTuning`), od tego uderzenia. Bez tego pola obowiązują poprzednie.

Ostatni wpis bez `shot` to stół, przy którym mecz przerwano.

## Wersje

Gra odtwarza mecz tylko wtedy, gdy w `format` i w `physics` MAJOR jest ten sam, a MINOR nie większy niż jej własny
(`recordTrouble`). Innego nie odtwarza wcale, a lista powtórek mówi dlaczego. Mecz bez wersji powstał przed formatem 1.0
i jest za stary.

**Fizyka** (`PHYSICS_VERSION` w `physics/flatPhysics.ts`)

- MAJOR: bile w uderzeniach, które były możliwe już wcześniej, pojadą inaczej. Pilnuje tego `flatPhysics.test.ts`:
  pada, gdy cokolwiek się zmieni, a wyniki nowej fizyki trafiają do `flatPhysics.golden.json` pod nowym numerem.
- MINOR: doszło coś, czego nie było (np. uderzenie z uniesionym kijem), a dawne uderzenia idą jak przedtem.

**Format** (`RECORD_FORMAT` w `gameRecord.ts`)

- MAJOR: starego zapisu nie da się już przeczytać, bo pole zniknęło albo znaczy co innego. Dotyczy to też `state`, czyli
  stanu reguł.
- MINOR: doszło coś, czego starsza gra nie odtworzy, np. nowa gra albo nowy rodzaj stołu (karambol bez łuz).
- Bez zmiany: nowe pole, które starsza gra może pominąć.

Mecz zapisuje najniższą wersję, która wystarcza do jego odtworzenia. Gdy karambol podniesie format do 1.1, 9-ball nadal
zapisze 1.0 i odtworzy go także starsza gra.

Zmiana wymiarów stołu, łuz, band albo bil nie zmienia żadnej wersji, bo mecz ma swój stół w zapisie.
