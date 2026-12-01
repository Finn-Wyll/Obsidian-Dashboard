// Sample notes for the browser preview. Plain Obsidian Markdown.
export const DEMO_FILES: Record<string, string> = {
  "Templates/Daily.md": `---
tags:
  - daily
---
## Focus

- [ ] 

## Notes

## Done today
`,
  "Templates/Meeting.md": `# {{title}}

**Date:** {{date:dddd D MMMM YYYY}}, {{time}}

## Attendees

- 

## Notes

## Actions

- [ ] 
`,
  "Welcome.md": `---
tags:
  - start
---
Inkwell edits your Obsidian vault without Markdown. Type / on an empty line to add a heading, a callout, a to-do list and more.

> [!tip] Links stay Obsidian links
> Type [[ or @ to link a page. Everything is saved as plain Markdown, so [[Graph basics]] and Bases keep working in Obsidian.

## Try it

- [x] Open this vault
- [ ] Press / on the line below
- [ ] Open the graph with the button in the sidebar

See [[Projects/Garden redesign]] for a longer example, or the [[Reading list.base|reading list]].
`,
  "Graph basics.md": `Every [[wikilink]] becomes an edge in the graph. Notes nobody links to show up as orphans.

Related: [[Welcome]], [[Projects/Garden redesign]].
`,
  "Projects/Garden redesign.md": `---
status: In progress
owner: Thandi
due: 2026-12-14
tags:
  - project
---
The back garden needs a layout that survives a Highveld summer.

> [!quote]
> [[Plant list]]

## Decisions

1. Keep the lemon tree where it is
2. Move the vegetable beds to the north fence
3. Drip irrigation on a timer

## Open questions

- Which ground cover handles foot traffic?
- Do we need a permit for the rain tank?

> [!warning] Budget
> Quotes for paving came in at twice the estimate. Revisit in January.

Linked from [[Welcome]] and [[Weekly review 2026-W47]].
`,
  "Projects/Plant list.md": `---
status: Draft
tags:
  - project
---
| Plant | Sun | Water |
| --- | --- | --- |
| Spekboom | Full | Low |
| Wild rosemary | Full | Low |
| Plectranthus | Shade | Medium |

Back to [[Garden redesign]].
`,
  "Journal/Weekly review 2026-W47.md": `## Wins

- Finished the [[Garden redesign]] plan
- Read two chapters of [[Deep Work]]

## Next week

- [ ] Call the paving contractor 📅 2026-11-28 ⏫
- [ ] Order seedlings 📅 ${new Date().toISOString().slice(0, 10)}
- [ ] Book the skip for garden waste ⏳ ${new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10)}
- [x] Measure the back fence ✅ 2026-11-25
`,
  "Reading/Deep Work.md": `---
author: Cal Newport
rating: 4
status: Reading
tags:
  - reading
---
==Focus is a skill==, not a trait. Notes from chapter two.

> [!note] Key idea
> Schedule deep work in blocks of at least ninety minutes.
`,
  "Reading/The Overstory.md": `---
author: Richard Powers
rating: 5
status: Finished
tags:
  - reading
---
Trees talk. Mentioned in [[Graph basics]].
`,
  "Reading list.base": `filters:
  and:
    - file.inFolder("Reading")
views:
  - type: table
    name: All books
    order:
      - file.name
      - author
      - status
      - rating
  - type: cards
    name: Shelf
    order:
      - file.name
      - author
`,
  "Projects/Garden journal.md": gardenJournal(),
};

/** A long, realistic page (a season of garden notes) for testing big documents. */
function gardenJournal(): string {
  const plants = ["lemon tree", "spekboom", "wild rosemary", "tomatoes", "basil", "agapanthus", "vygies", "fennel", "lavender", "spinach"];
  const jobs = ["watered deeply in the evening", "mulched with bark chips", "checked for aphids", "staked the new growth", "pinched out the side shoots", "added compost around the drip line"];
  const weeks: string[] = [];
  for (let w = 1; w <= 36; w++) {
    const a = plants[w % plants.length];
    const b = plants[(w * 3) % plants.length];
    weeks.push(`## Week ${w}

The ${a} ${jobs[w % jobs.length]}; the ${b} ${jobs[(w + 2) % jobs.length]}. Rain gauge read ${(w * 7) % 31} mm, and the afternoons stayed hot, so the shade cloth went back over the vegetable beds.

- [${w % 3 === 0 ? "x" : " "}] ${jobs[(w + 1) % jobs.length].replace(/^./, (c) => c.toUpperCase())} for the ${a}
- [ ] Note how the ${b} handles the heat
- Ideas: move the ${plants[(w + 5) % plants.length]} closer to [[Plant list|the plant list]] favourites

> [!tip] Lesson
> ${w % 2 ? "Water before nine or after five; midday water just evaporates." : "A thick layer of mulch halves how often the beds need water."}
`);
  }
  return `---
tags:
  - garden
---
A running log of the back garden through the season, written every Sunday.

${weeks.join("\n")}`;
}
