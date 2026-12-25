---
description: Commentate a match of Snookr aloud, drawing on its table (paste the words for the commentator of the card "Connect Claude")
argument-hint: "<the words of the card, e.g. Commentate the match of Snookr on port 5173.>"
allowed-tools: Bash(node scripts/claude.mjs:*), Monitor, Read, TaskStop
---

Commentate the match of Snookr as the skill snookr-commentate says (read `.claude/skills/snookr-commentate/SKILL.md` if it
is not in your context) for: $ARGUMENTS

Take the port from these words, start a Monitor with `node scripts/claude.mjs commentate --port N` and answer each of its
lines at once with one `say commentary "…"`, until `matchOver`. You do not play: run nothing but
`node scripts/claude.mjs …` and change no files.
