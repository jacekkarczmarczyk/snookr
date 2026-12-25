# Moduły

Każdy katalog jest tu modułem. Moduł może używać tylko tych, które wymienia tabela; resztę zatrzymuje lint (`MODULES`
w `eslint.config.js`, jedyne miejsce, w którym się to zmienia). Nie ma cykli: moduł używa tylko tych, które stoją wyżej.

| Moduł | Co w nim jest | Czego używa |
| --- | --- | --- |
| `math` | punkty, wektory, odcinki, łuki | – |
| `rules` | reguły gier i ich ocena uderzenia; bez strony i fizyki, mógłby być osobną paczką | – |
| `drawing` | rysowanie stołu, bil, planu, myśli i pisaka ze zwykłych danych | – |
| `bridge` | protokół między stroną a Claude'em, także dla serwera deweloperskiego | – |
| `players` | miejsca przy stole, poziomy i cechy Claude'a, dokładność człowieka | – |
| `physics` | ruch bil: parametry, gotowe ustawienia, bandy, zegar, uderzenie kijem | `math` `rules` |
| `table` | gry do wyboru, ich stoły i kieszenie, `Game` (stół z bilami i regułami), obraz stołu | `math` `physics` `rules` `drawing` |
| `texts` | wszystko, co gracz czyta, po polsku i angielsku, osobny plik na każdą część gry | `physics` `table` `rules` `drawing` |
| `api` | dane, które dostają i wysyłają gracze spoza strony (same typy) | `players` `rules` `drawing` |
| `shots` | uderzenia bez zagrania: symulacje, łuzy, linie, bila duch | `math` `physics` `table` `api` `rules` `drawing` |
| `sound` | dźwięki, publiczność, głośność | `physics` `shots` `api` `rules` |
| `desktop` | aplikacja wokół strony: ustawienia, pliki, aktualizacje, program Claude'a | `texts` |
| `commentary` | komentator: co wie, co mówi, jego głos i pisak | `shots` `api` `texts` `desktop` `drawing` |
| `match` | mecz: czyja kolej, uderzenie, wynik, zegary, pytania, zapis | `math` `physics` `table` `shots` `players` `sound` `texts` `rules` `drawing` |
| `replay` | powtórka zapisanego meczu i jej komentarz | jak `match` (bez `sound` i `drawing`), a do tego `match` `commentary` `desktop` `api` |
| `claude` | Claude przy stole: polecenia, zdarzenia, myślenie pokazywane kijem, jego sesje w aplikacji (`app/`) | wszystko oprócz `sound` i `vue` |
| `vue` | ekrany i okna, style (`vue/styles`) | wszystko oprócz `bridge` |

`main.ts` i `router.ts` składają to w całość, `publicUrl.ts` jest dla wszystkich. Testy i pliki `testing.ts` mogą brać,
czego potrzebują, z każdego modułu.

Format zapisu meczu i zasady zmiany jego wersji oraz wersji fizyki opisuje [match/RECORD.md](match/RECORD.md).

## Dwie sesje naraz

- Jedna sesja, jeden moduł: `physics`, `rules`, `drawing`, `sound`, `commentary`, `desktop` i `replay` rzadko wymagają
  zmian gdzie indziej.
- `match/GameController.ts` i `claude/PlayerApi.ts` to miejsca, w których części się spotykają, więc dwie sesje nie
  powinny zmieniać ich jednocześnie. Co może, leży obok: zegary (`GameClocks`), publiczność (`TableCrowd`), deklaracje
  (`calling`), powtórki i zapisy (`RecordsApi`), sprawdzanie poleceń (`checkCommands`), kij przed uderzeniem (`cueShow`).
- Nowy napis trafia do pliku swojej części w `texts` (typ, polski i angielski razem), nowy styl do swojego pliku
  w `vue/styles`.
- Zmianę tego, co inne moduły importują, rób w osobnym commicie.
