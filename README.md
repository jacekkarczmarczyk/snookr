# snookr

Snooker i bilard w przeglądarce, dla dwóch ludzi albo z Claude'em jako graczem.

## Uruchomienie gry

```
pnpm install
pnpm dev
```

Gra otwiera się pod adresem, który wypisze `pnpm dev` (zwykle `http://localhost:5173`).

## Gra z Claude'em (np. na modelu Haiku, z komentarzem)

Claude gra z osobnej sesji Claude Code, która umie tylko grać: nie edytuje plików i nie zajmuje się niczym innym.

1. Uruchom grę (`pnpm dev`) i otwórz ją w przeglądarce.
2. Wybierz grę z listy. W oknie startowym ustaw jednego z graczy na Claude'a, wybierz jego poziom i kliknij „Graj”.
3. Pojawi się karta z tekstem dla Claude'a. Kliknij „Kopiuj”.
4. W nowym terminalu, w katalogu projektu, wklej ten tekst w cudzysłowie:

   ```
   pnpm claude:play --model haiku "Zagraj w Snookr na porcie 5173 za gracza 2 (Claude, poziom pro)."
   ```

5. Mecz zacznie się sam, gdy Claude się połączy. Karta gry musi być widoczna: ukrytą przeglądarka usypia.

**Model a poziom.** `--model` wybiera, kto myśli (`haiku`, `sonnet`, `opus`); bez niego sesja używa domyślnego
modelu Claude Code. Poziom z okna startowego (amator, klub, pro…) to osobna rzecz: dokładność ręki i to, ile uderzeń
Claude może sprawdzić przed zagraniem.

**Komentarz** prowadzi osobna sesja, która nie gra, tylko mówi i rysuje po stole. Zaznacz na karcie „Z komentarzem”, skopiuj drugi
tekst i wklej go w kolejnym terminalu; model wybierasz tak samo:

```
pnpm claude:commentate --model sonnet "Komentuj mecz w Snookr na porcie 5173."
```

Co widać na stole podczas komentarza (rysunek komentatora na zmianę z myśleniem Claude'a, tylko jedno albo tylko drugie), wybierasz w
ustawieniach gry. Gdy gra człowiek, komentator nie podpowiada i nie rysuje. Styl komentatora to plik w
`.claude/skills/snookr-commentate/styles/`.

**Claude kontra Claude.** Ustaw obu graczy na Claude'a; tekst z karty obejmie wtedy obu i wystarczy jedna sesja.

**Gdy w trakcie meczu pojawi się „Claude nie jest połączony”**, wklej tekst z karty do tej samej sesji.

Zasady gry dla Claude'a: `.claude/skills/snookr-play/SKILL.md`, komentatora: `.claude/skills/snookr-commentate/SKILL.md`.
