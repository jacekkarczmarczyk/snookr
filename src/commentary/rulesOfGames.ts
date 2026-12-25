/** The match for the commentator (describeMatch of src/match/matchFacts.ts): the name of its file of rules and the setup in a line */
export interface DescribedMatch {
    rules: string;
    setup: string;
}

/** The rules of the games for the commentator (SNKR-213), by the names of rulesOf (src/match/matchFacts.ts) */
const RULES = Object.fromEntries(
    Object.entries(import.meta.glob<string>('../../.claude/skills/snookr-commentate/rules/*.md', { query: '?raw', import: 'default', eager: true }))
        .map(([path, text]) => [path.replace(/^.*\/|\.md$/g, ''), text]),
);

/** The text of the rules; empty: there are none of the name */
export function rulesText(name: string): string {
    return RULES[name] ?? '';
}

/** What the commentator is told of the match besides how to commentate: the rules of its game and how it is set up */
export function matchInstructions({ rules, setup }: DescribedMatch): string {
    return `${rulesText(rules)}
## Ustawienia tego meczu

${setup}`;
}
