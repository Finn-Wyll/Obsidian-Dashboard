# Inkwell

A native macOS app for writing in your Obsidian vault the way you would in Notion. Type `/` for headings, callouts, to-dos, tables and databases; type `[[` or `@` to link a page. Every page is still a plain Markdown file in your vault, so Obsidian's graph, backlinks, Bases and plugins keep working exactly as before.

Built with Tauri 2 (Rust) and React. macOS is the focus; Windows and Linux builds come from the same code base when you want them.

## What you get

- **Vault dashboard**: the start page shows every vault as a large card in a carousel, with the one you used last in the centre. Drag, flick, scroll or use the arrow keys, and press Return to open. The cards follow your skin: save slots in *Level Up*, wardrobes in *Glam* and dossiers in *Redline*. New vaults you create are added to Obsidian's vault list. To skip the dashboard, go to Settings, Pages and vaults.
- **Notion-style editor**
  - Type `/` for a grouped block menu with icons and Markdown hints. Your recently used blocks are pinned at the top, and you close it with Esc.
  - "Press / to insert blocks" placeholders.
  - Hover a block for **+** and **⋮⋮**: drag to move, click for Delete, Duplicate or Turn into.
  - Selecting text shows a toolbar for Bold, Italic, Strikethrough, Code, Highlight and Link.
  - Tab nests blocks. Markdown shortcuts still work if you ever want them.
  - Reorder lists and blocks by dragging: **⋮⋮** on the Mac, or the grip beside the line you're editing on iPhone.
- **Obsidian callouts**: grey Notion-style boxes, with the type picked from Obsidian's callout types (click the icon). Toggles are collapsible callouts, so they fold in Obsidian too.
- **Import and export**: export a page as Markdown, Word (.docx) or plain text from the toolbar, the sidebar menu or ⌘K. Import .md, .txt and .docx files as new pages; pictures in Word files are saved as attachments.
- **Editor defaults** (Settings): the callout type new callouts start as, whether they have a title or fold, whether toggles start collapsed, where new pages go, spell checking and the links panel.
- **Properties**: frontmatter shown as Notion-style rows for text, number, checkbox, date, list and tags. Comments and key order in your YAML are kept.
- **Links**: `[[` or `@` opens a page picker with "New page". Links are underlined page names, and unresolved links are dimmed and create the page on click.
- **Graph**: a full graph view, plus a local graph with depth 1 to 3 next to every page. It reads your vault's `.obsidian/graph.json` for colour groups and forces. You can drag nodes, scroll to pan, pinch or ⌘-scroll to zoom, and double-click to re-frame.
- **Databases (Bases)**: **New database** (`/database`, the command palette, a folder's menu, or + on iPhone) asks what to show: a folder you already have, a tag, or a kind of page such as `type: person`, with a live count and preview, then which properties become columns and whether it's a table, cards or a list. Inside a database, the toolbar changes where its pages come from, adds filters ("status is active", "rating is at least 4"), sorts, columns and views, and searches it; click a column header to sort, rename or hide it. **New** adds a page that belongs there (its folder, tag or property, from the matching template when there is one). Everything is saved as a standard `.base` file, so Obsidian shows the same database, and filters written in Obsidian are kept.
- **Property search**: search understands properties: `status:active`, `status:"in progress"`, `rating>3`, `due<2026-12-31`, `[author]` (has it), `tag:book`, `path:Projects`, and `-` to exclude. Plain words also find property values.
- **Embeds**: `![[image.png]]`, notes (including `#Heading` sections), audio, video and Bases.
- **Daily notes and templates**: **Today** (⌘D) opens or creates today's note with Obsidian's Daily notes settings (folder, date format, template). **Templates** (sidebar, or Settings on iPhone) has its own page: your templates, ready-made ones for a person, place, company, meeting, project, book, recipe, trip, daily note and weekly review, and the folder and date settings (shared with Obsidian). The templates folder is kept out of the sidebar and search. **⇧⌘N** makes a page from a template in two keystrokes; on iPhone, tap **+ › From Template** or long-press the app icon. In a page, `/` lists templates to insert; `{{title}}`, `{{date}}` and `{{time}}` are filled in as Obsidian does, and a template shows buttons to insert them.
- **Tasks** (⌘L): every to-do in the vault in one list, grouped into Overdue, Today, Next 7 days, Later and No date. Dates and priorities written by Obsidian's Tasks plugin (📅 ⏳ ⏫) and Dataview fields are understood. Tick tasks off in place, jump to the page a task is on, or add one to today's note.
- **Quick capture**: on the Mac, press ⌃⌥Space anywhere (or use the menu-bar icon) for a floating Quick note panel; Return adds a timestamped line, or a to-do with ⌘T, to today's note. On iPhone, the Jot something down field at the top of the vault does the same.
- **Page history**: earlier versions of each page are kept on this device (never in the vault) while you edit; preview what changed and restore any of them from the ⋯ menu.
- **Writing**: word count and reading time (counting your selection too), focus mode (⌘⇧F), and Print or Save as PDF (⌘P).
- **Tabs and split view** (Mac): ⌘T opens a tab, ⌘W closes it, ⌘⇧T brings it back, ⌘1–9 and ⌃Tab switch. ⌘-click any page or link to open it in a new tab, ⌥⌘-click to open it to the side, or press ⌘⇧\ to split. Drag tabs to reorder them, onto the other side, or onto the right edge of a page to split; drag the divider to resize. Tabs are remembered for each vault.
- **Navigation and files**
  - Sidebar tree with drag-to-move (folders open as you hover), inline rename, right-click menu, and Move to trash with Undo.
  - **Move to…** (⌘⇧M, the right-click menu, or swipe a row on iPhone) picks a folder, or makes a new one, and updates links.
  - **Bookmarks** (shared with Obsidian) and **Recent** pages at the top of the sidebar.
  - **Outline** of the page's headings, **find in page** (⌘F), and clickable **#tags** (⌘K, type `#`).
  - Paste or drop images and files into a page to save them as attachments.
  - Back and forward buttons.
  - ⌘K search across titles and text.
  - Live reload when you edit the same file in Obsidian.
- **Skins**: *Paper* (default; native, quiet, light and dark), *Redline* (neon-noir HUD), *Level Up* (comic and arcade) and *Glam* (hot pink and glossy), plus your own.

## iPhone app

The same app runs on iPhone with its own layout, built on iOS 26 conventions.

**Tabs**
- A floating tab bar with **Today**, **Pages**, **Tasks** and **Search**. Each tab keeps its own place; tap the current tab again to go back to its top.
- **Today**: jot something down (it goes into today's note), today's note, what's due (tick it off right there), recent pages to jump back into, and bookmarks. The vault button at the top switches vaults and opens Settings.

**Navigation**
- Large titles, and round glass buttons floating over the content. The tab bar tucks away while you're on a page.
- Swipe from the left edge to go back. The screen follows your finger and finishes or cancels based on where the flick is heading.
- Pages open instantly: the text shows straight away and the editor attaches once the screen has slid in.

**Lists and sheets**
- Swipe a row left to Rename, Move or Delete, or swipe it all the way to delete.
- A page's ⋯ button opens Bookmark, Find, Links and History, plus Rename, Move, Export and more.
- Bottom sheets for page info (local graph, backlinks, links, tags), adding blocks and actions. Drag a sheet between half and full height, or flick it closed.

**Writing**
- A toolbar sits on the keyboard: **+** to add a block, Turn into, To-do, List, Link page, Indent, Outdent, Undo and Hide keyboard.
- Selecting text switches the toolbar to Bold, Italic, Strikethrough and Highlight.
- Typing `/` and `[[` works too.

**Graph:** the full graph supports pinch to zoom and drag to pan.

All motion uses springs set the way Apple specifies them (damping ratio and response), with the finger's release velocity handed to the spring, momentum projection and rubber-banding. With Reduce Motion on, everything becomes short cross-fades.

**Using your Obsidian vault on iPhone.** iOS keeps each app's files separate, so Inkwell asks once: tap **Open a vault folder…** and pick it in Files, for example **iCloud Drive → Obsidian → My Vault**. Inkwell remembers the permission, and asks iCloud to download any notes that aren't on the phone yet. Vaults you create in Inkwell live in Files under **On My iPhone → Inkwell**.

**What differs from the Mac:**
- There's no live file watching. Changes made in Obsidian appear when you return to Inkwell.
- The Obsidian CLI and Headless don't exist on iOS, so links are updated by Inkwell itself.
- "Open in Obsidian" switches to the Obsidian app.

**Build for iPhone.** You need a Mac with Xcode.

```bash
npm run tauri ios init
```

```bash
npm run tauri ios dev
```

Installing on a real device needs your Apple developer team. Set it with `APPLE_DEVELOPMENT_TEAM` or in Xcode. CI builds a Simulator version on every push.

Android is the same code. It still needs an Android version of the folder-access plugin (Storage Access Framework) before it can open vaults outside the app.

## How the Markdown stays clean

| In the editor | Saved as |
|---|---|
| `/heading1` … `/heading4` | `#` … `####` |
| Bulleted, numbered, to-do list | `-`, `1.`, `- [ ]` / `- [x]` |
| Callout (untitled) | `> [!note]` then the text |
| Callout with title | `> [!warning] Title` |
| Toggle | `> [!note]- Title` (folded callout) |
| Quote, Divider, Code, Table | `>`, `---`, fenced code, GFM table |
| Link to page | `[[Page]]` (shortest unique path, like Obsidian) |
| Image or file | `![[file.png]]`, saved in your attachment folder setting |
| Database | `Name.base` + a `Name/` folder for its pages |
| Math, hidden comment | `$$ … $$`, `%% … %%` |
| Highlight | `==text==` |

Rules that keep your vault safe:

- **Opening a page never rewrites it.** A file is only written after you change something, and blocks you didn't touch are saved byte-for-byte as they were.
- **Syntax Inkwell doesn't edit visually** (raw HTML, math, comments, inline images) is kept verbatim as a locked block or chip.
- **Footnotes, block IDs (`^id`), inline math and tags** are left exactly as written.
- **Invalid YAML frontmatter** is shown read-only and never rewritten.
- **Saves are atomic** (write to a temp file, then rename).

The converter has round-trip tests for every construct in the table: `npm test`.

## Obsidian integration

- **Vaults.** The picker lists the vaults Obsidian already knows about (from Obsidian's `obsidian.json`). You can also open any folder or create a new vault.
- **Official Obsidian CLI** (`obsidian`), used when it is installed and Obsidian is running:
  - Renames and moves go through `obsidian move`, so Obsidian updates every link to the page.
  - "Open in Obsidian" uses `obsidian open`.
  - Without the CLI, Inkwell updates links itself and falls back to `obsidian://` links.
  - To turn the CLI on, in Obsidian go to **Settings → General → Command line interface**.
- **Obsidian Headless** (`ob`): when it's installed, the sidebar shows **Sync now**, which runs `ob sync` for the open vault. To set it up:

  ```bash
  npm install -g obsidian-headless
  ```

  ```bash
  ob login
  ```

  Don't run the desktop app's Sync and Headless Sync on the same vault on the same Mac.

Settings (⌘,) shows whether each tool was found.

## Skins

A skin restyles the app through CSS tokens and replaces its animations through named motion hooks: `menuIn`, `menuOut`, `dialogIn`, `dialogOut`, `pageIn`, `listIn`, `toastIn`, `toastOut`, `headingIn` and `press`. A skin can also run an `ambient` effect. All motion respects **Reduce motion** (plain cross-fades, no ambient effects) and **Reduce transparency**.

**More built-in skins.** Each one has its own animations, and each reacts to creating, saving and deleting pages. These are original designs inspired by a look, with no names, characters, logos, fonts or artwork from the originals.

- **Level Up**, inspired by the comic and video-game style of Scott Pilgrim:
  - comic-panel ink outlines and halftone paper
  - pages slam in and menus pop with overshoot
  - "+1 PAGE" floats up when you create a page; "K.O.!" bursts with a screen shake when you delete one
  - a hit-combo counter climbs while you type fast
- **Glam**, inspired by Barbie:
  - hot pink, glossy pill buttons and rounded type, in light and dark
  - bouncy springs and sparkle bursts
  - a gloss shine sweeps across buttons every few seconds

**Custom skins** are folders in `~/Library/Application Support/Inkwell/skins/`. Use **Settings → Open skins folder**, then **Reload skins**. Each folder holds:

- `skin.json`: name, description, `colorScheme`, swatch, and motion as anime.js parameters. Motion is declarative, so a downloaded skin can never run code.
- `skin.css`: styles scoped to `:root[data-skin="custom-<folder name>"]`.

See [`skins/midnight`](skins/midnight) for a complete example.

**Redline** (built in) is an original neon-noir HUD inspired by the cyberpsychosis look in cyberpunk fiction:

- alarm red on black, with scanlines, film grain and a rolling scan band
- clipped HUD corners
- pages that boot in sliced and RGB-split
- labels that decode from block noise
- CRT power-on and power-off dialogs
- a UI that glitches every few seconds (paused while you type, and never touching the text you're editing)

## Develop

```bash
npm install
```

```bash
npm run tauri dev
```

`npm run dev` runs the UI alone in a browser with an in-memory demo vault, which is handy for UI work.

```bash
npm test
```

```bash
npm run tauri build
```

The last command produces `src-tauri/target/release/bundle/macos/Inkwell.app` and a `.dmg`. Building needs Node 22+, Rust, and Xcode Command Line Tools.

CI (`.github/workflows/build.yml`) runs the tests and builds a universal (Apple silicon + Intel) `.dmg` on every push; download it from the run's artifacts. The build is not signed yet, so the first time, right-click the app and choose **Open**.

## Project layout

```
src/
  lib/markdown/   Obsidian Markdown ⇄ editor blocks (+ tests)
  lib/vault/      vault store, link resolution and rename rewriting (+ tests)
  lib/bases/      .base parsing and filter evaluation (+ tests)
  lib/graph/      graph model and graph.json settings
  lib/skins/      skin registry, motion hooks, Paper + Redline
  lib/backend/    Tauri bridge and the in-browser demo vault
  components/     app UI; components/editor/ is the Notion-style editor
  mobile/         iPhone layout: navigation stack, sheets, swipe rows, keyboard toolbar, gesture physics
src-tauri/        Rust: file I/O, watcher, vault discovery, Obsidian CLI + Headless
  plugins/folder-access/  Swift plugin: pick a vault folder on iOS and keep access to it
skins/midnight/   example custom skin
```

## Known limits

- Notion features that Markdown can't store are left out: text and background colours, columns, underline and synced blocks.
- Bases support the common filters and the table and card views. Formulas and summaries show in Obsidian but not yet here.
- `.canvas` files open in Obsidian.
