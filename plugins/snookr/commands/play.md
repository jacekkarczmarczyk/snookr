---
description: Play a match of Snookr for the players on the card "Connect Claude" of the game (paste its words)
argument-hint: "<the words of the card, e.g. Play Snookr on the port 5173 for the player 2 (Claude, level pro). No commentary.>"
allowed-tools: Bash(node scripts/claude.mjs:*), Monitor, Read, TaskStop
---

Play Snookr as the skill snookr-play says (read `.claude/skills/snookr-play/SKILL.md` if it is not in your
context) for: $ARGUMENTS

Take from these words the port, the players you play for (player 1 = `--player 0`, player 2 = `--player 1`) and
whether there is the commentary; start the Monitors at once (`watch` for each of your players, `commentate` with the
commentary) and play every turn until `matchOver`. Run nothing but `node scripts/claude.mjs …` and change no files.
On a pool table `pots --player P [--play 1]` and `hit --player P [--play 1]` find a plain pot or a legal hit at once.
Never end your answer while it is your turn: `shoot` and `--play 1` say `yourTurn` when the balls stop; `true` — play the
next shot at once, in the same answer.
