// Templates: settings, the starter gallery, and making or removing templates.
// Settings live where Obsidian keeps them (.obsidian/templates.json and
// .obsidian/daily-notes.json), so both apps agree on folders and formats.
import { backend } from "../backend";
import { splitFrontmatter } from "../markdown/note";
import { readJson, refreshTemplateConfig, templatesNow } from "./daily";
import { dailyConfig, formatDate, templatesConfig } from "./periodic";
import { useVault } from "./store";
import { templateFolder } from "./templateFolder";

export type TemplateSettings = {
  /** Folder holding the templates (Obsidian: Settings > Templates). */
  folder: string;
  /** Format for {{date}} and {{time}}. */
  dateFormat: string;
  timeFormat: string;
  /** Daily notes: where they go, how they're named, and their template. */
  dailyFolder: string;
  dailyFormat: string;
  dailyTemplate: string;
};

export async function getTemplateSettings(): Promise<TemplateSettings> {
  const t = templatesConfig(await readJson("templates.json"));
  const d = dailyConfig(await readJson("daily-notes.json"));
  return {
    folder: t.folder,
    dateFormat: t.dateFormat,
    timeFormat: t.timeFormat,
    dailyFolder: d.folder,
    dailyFormat: d.format,
    dailyTemplate: d.template,
  };
}

/** Saves changed settings into Obsidian's own files, keeping any other keys there. */
export async function saveTemplateSettings(change: Partial<TemplateSettings>) {
  const v = useVault.getState().vault;
  if (!v) return getTemplateSettings();
  const merge = async (name: string, values: Record<string, string | undefined>) => {
    if (Object.values(values).every((x) => x === undefined)) return;
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse((await readJson(name)) ?? "{}");
    } catch {
      /* start fresh */
    }
    for (const [k, val] of Object.entries(values)) if (val !== undefined) json[k] = val.trim();
    await backend.writeConfig(v.path, name, JSON.stringify(json, null, 2) + "\n");
  };
  await merge("templates.json", { folder: change.folder, dateFormat: change.dateFormat, timeFormat: change.timeFormat });
  await merge("daily-notes.json", { folder: change.dailyFolder, format: change.dailyFormat, template: change.dailyTemplate });
  await refreshTemplateConfig();
  return getTemplateSettings();
}

/** What a date format looks like today, for previews next to the setting. */
export function previewFormat(format: string) {
  return formatDate(new Date(), format || "YYYY-MM-DD");
}

/** The placeholders a template can use, for the insert buttons. */
export const PLACEHOLDERS = [
  { token: "{{title}}", label: "Page name" },
  { token: "{{date}}", label: "Today’s date" },
  { token: "{{time}}", label: "Current time" },
  { token: "{{date:dddd D MMMM}}", label: "Long date" },
];

export type Starter = { id: string; name: string; description: string; icon: string; symbol: string; content: string };

/**
 * Ready-made templates. Properties use plain YAML that Obsidian, Dataview and
 * Bases all read; [[links]] in properties connect people to companies and so on.
 */
export const STARTERS: Starter[] = [
  {
    id: "person",
    name: "Person",
    description: "Someone you know: how you met, what they do, follow-ups.",
    icon: "User",
    symbol: "person.crop.circle",
    content: `---
type: person
company:
role:
email:
phone:
birthday:
met: "{{date}}"
tags:
  - person
---
## About

## How we met

## Notes
- {{date}}:

## Follow-ups
- [ ]
`,
  },
  {
    id: "place",
    name: "Place",
    description: "A spot worth remembering: address, why go, what to order.",
    icon: "MapPin",
    symbol: "mappin.and.ellipse",
    content: `---
type: place
address:
city:
country:
website:
visited: "{{date}}"
rating:
tags:
  - place
---
## Why go

## Notes

## Nearby
`,
  },
  {
    id: "company",
    name: "Company",
    description: "An organisation: what they do, who you know there, history.",
    icon: "Buildings",
    symbol: "building.2",
    content: `---
type: company
website:
industry:
location:
people: []
tags:
  - company
---
## Overview

## People

## Products and services

## Timeline
- {{date}}:
`,
  },
  {
    id: "meeting",
    name: "Meeting",
    description: "Agenda, notes, decisions and action items.",
    icon: "UsersThree",
    symbol: "person.3",
    content: `---
type: meeting
date: "{{date}}"
attendees: []
project:
---
## Agenda
-

## Notes

## Decisions

## Actions
- [ ]
`,
  },
  {
    id: "project",
    name: "Project",
    description: "Goal, next actions and a running log.",
    icon: "Kanban",
    symbol: "folder.badge.gearshape",
    content: `---
type: project
status: active
started: "{{date}}"
due:
tags:
  - project
---
## Goal

## Next actions
- [ ]

## Notes

## Log
- {{date}}: Started
`,
  },
  {
    id: "book",
    name: "Book",
    description: "Author, rating, highlights and what stayed with you.",
    icon: "BookOpen",
    symbol: "book.closed",
    content: `---
type: book
author:
year:
started: "{{date}}"
finished:
rating:
tags:
  - book
---
## Summary

## Highlights
>

## Thoughts
`,
  },
  {
    id: "recipe",
    name: "Recipe",
    description: "Ingredients as a checklist, then the method.",
    icon: "CookingPot",
    symbol: "fork.knife",
    content: `---
type: recipe
serves:
time:
source:
tags:
  - recipe
---
## Ingredients
- [ ]

## Method
1.

## Notes
`,
  },
  {
    id: "trip",
    name: "Trip",
    description: "Dates, plans per day, packing list and bookings.",
    icon: "AirplaneTilt",
    symbol: "airplane",
    content: `---
type: trip
destination:
from:
to:
tags:
  - trip
---
## Plan
### Day 1

## Bookings

## Packing
- [ ] Passport
- [ ] Chargers
`,
  },
  {
    id: "daily",
    name: "Daily note",
    description: "A morning check-in: focus, tasks and a short log.",
    icon: "SunHorizon",
    symbol: "sun.horizon",
    content: `# {{date:dddd D MMMM}}

## Focus
-

## Tasks
- [ ]

## Log
- {{time}}:
`,
  },
  {
    id: "weekly",
    name: "Weekly review",
    description: "Wins, what got stuck, and the plan for next week.",
    icon: "CalendarCheck",
    symbol: "calendar.badge.checkmark",
    content: `---
type: review
week: "{{date:YYYY-[W]WW}}"
---
## Wins

## Stuck on

## Next week
- [ ]
`,
  },
];

/** Templates in the vault, with a few readable words of each. */
export function templateList() {
  const notes = useVault.getState().notes;
  return templatesNow().map((path) => {
    const content = notes[path]?.content ?? "";
    const body = splitFrontmatter(content).body;
    const props = (splitFrontmatter(content).raw.match(/^[A-Za-z][\w-]*:/gm) ?? []).length;
    const sections = (body.match(/^#{1,3}\s+(.+)$/gm) ?? []).map((h) => h.replace(/^#+\s+/, "").replace(/\{\{[^}]+\}\}/g, "…"));
    return { path, name: path.split("/").pop()!.replace(/\.md$/i, ""), properties: props, sections: sections.slice(0, 5) };
  });
}

/** A new template page in the templates folder; returns its path. */
export async function createTemplate(name: string, content = "# {{title}}\n\n") {
  return useVault.getState().createNote(templateFolder(), name.trim() || "New template", content);
}

/** Adds a starter to the vault's templates (renamed if one already has its name). */
export async function installStarter(id: string) {
  const starter = STARTERS.find((s) => s.id === id);
  if (!starter) throw new Error("Unknown starter template");
  return createTemplate(starter.name, starter.content);
}

/** Starters not yet in the vault (by name). */
export function missingStarters() {
  const have = new Set(templatesNow().map((p) => p.split("/").pop()!.replace(/\.md$/i, "").toLowerCase()));
  return STARTERS.filter((s) => !have.has(s.name.toLowerCase()));
}
