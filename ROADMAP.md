# Inkwell roadmap

Future releases, ordered by what matters most to people choosing a notes app.
The ranking combines two rounds of research (December 2026):

- **Independent sources**: Hacker News threads, personal "after years of
  switching" posts and editorial reviews. These weigh most.
- **Industry roundups**: review sites and app makers' own guides. Used to fill
  in features, weighted lower because they have something to sell.

Both agree on the top of the list: people stay with a notes app that opens
instantly, never loses a word and finds anything. Feature count comes last.

## Ranked needs

| # | Need | Who says so | Inkwell today |
| --- | --- | --- | --- |
| 1 | **Instant capture**: open and type in under half a second, from anywhere | Independent (HN, reviewers) and industry (Forte) | Mac: global hotkey. iPhone: Today's jot box only, behind an engine cold start |
| 2 | **Sync that never loses work**: no overwrites, no silent conflicts | Independent, the most common reason people quit an app | Relies on iCloud or Obsidian Sync; no conflict handling |
| 3 | **Fast, reliable search at thousands of notes** | Both | Full-text and tag search; reads every note at launch |
| 4 | **Own your files, offline** | Both (main reason for leaving Notion) | Done: plain Markdown in the vault |
| 5 | **Good out of the box**: no setup chores | Independent (why people leave Obsidian) | Strong editor; no first-run guidance |
| 6 | **Stays fast as the vault grows** | Independent | Loads the whole vault into memory |
| 7 | **Reliability and recovery**: backups, undo, history | Both | Page history and Obsidian trash; no vault backup |
| 8 | **Every device**: iPhone, iPad, Mac (web is a plus) | Both | iPhone and Mac; iPad runs the phone layout |
| 9 | **Clean, distraction-free writing with linking and formatting** | Both | Done: blocks, links, highlights, focus mode |
| 10 | **Bring things in**: share sheet, web clipper, Readwise | Industry (Forte) | Import of .md, .txt, .docx only |
| 11 | **Media capture**: scan documents, photos, voice memos, Pencil, PDF notes | Industry (Goodnotes, Apple Notes) | Pasted images only |
| 12 | **Privacy**: app lock, optional encryption | Both (Standard Notes converts) | None |
| 13 | **Sharing**: send a page to someone | Industry | Export to Markdown, Word, text, PDF |
| 14 | **AI only if asked**: never pushed, off by default | Independent (people leave apps over forced AI) | None, deliberately |

Polish that research doesn't rank but is already known: skin-styled top bar
buttons on iPhone, and the gap above a Redline page's first heading seen once
in the Simulator.

## Releases

### 0.7 Capture in a second (needs 1, 5)

- iPhone widgets: home screen and lock screen "Jot" and "Today's note".
- Share sheet extension: send text, links and images from any app to today's
  note or a chosen page.
- Siri and Shortcuts actions: "Add to Inkwell", "Add a task", "Open today".
- Control Center and Action button control for a new jot.
- Faster cold start: show Today natively from a cached snapshot while the
  engine loads, and keep the engine warm in the background.
- First run: a short guided setup (open your Obsidian iCloud folder or make a
  vault), with a sample page that teaches `/`, `[[` and swipe gestures.

### 0.8 Never lose a word (needs 2, 7)

- Before saving, check whether the file changed on disk; if both changed, keep
  both (a "conflict" copy next to the page) and show a merge view.
- Watch iCloud download and upload state; show when a page isn't synced yet.
- Write through file coordination on Mac as on iPhone.
- Crash-safe drafts: unsaved edits survive the app being killed.
- Vault backup: a dated zip of the vault on demand or weekly, kept locally.
- History for every page across devices (stored in the vault, Obsidian-safe).

### 0.9 Find anything, fast (needs 3, 6)

- A persistent search index, so launch doesn't read every note.
- Load page text on demand; keep only titles, links and tags in memory.
- Search operators: `tag:`, `path:`, `task:`, dates, and saved searches.
- Typo-tolerant title search and recent searches.
- Measured budgets: open in under 500 ms and search in under 100 ms on a
  10,000-note vault, checked in CI.

### 0.10 Every device (need 8)

- iPad: sidebar, split view, keyboard shortcuts and pointer support.
- Mac and iPhone parity for Tasks, Today and the vault switcher.
- Read-only web view of a vault (stretch goal).

### 0.11 Bring the outside in (needs 10, 11)

- Safari web clipper (clean article text to Markdown).
- Readwise and Kindle highlights import.
- Document scanner with on-device text recognition into a page.
- Voice memo block with on-device transcription.
- Apple Pencil sketch block, and PDF annotation saved beside the PDF.

### 0.12 Privacy and sharing (needs 12, 13)

- Face ID or passcode app lock.
- Optional encrypted pages (encrypted in the file, readable with a password).
- Share a page as a read-only link or a formatted PDF from the share sheet.

### Later (need 14)

- Opt-in, on-device AI: summarise a page, suggest links, clean up dictation.
  Off by default, never in the capture path, never sends notes anywhere
  without asking.

## Sources

Independent:
[HN: notes apps take too long to open](https://news.ycombinator.com/item?id=40927122),
[HN: Why Evernote failed](https://news.ycombinator.com/item?id=19552221),
[HN: Evernote, the bug-ridden elephant](https://news.ycombinator.com/item?id=7009995),
[HN: OneNote](https://news.ycombinator.com/item?id=36611325),
[HN: Apple Notes](https://news.ycombinator.com/item?id=44188798),
[HN: What note taking app do you use](https://news.ycombinator.com/item?id=41228758),
[HN: note-taking or knowledge base](https://news.ycombinator.com/item?id=38834440),
[MacStories: El Capitan review](https://www.macstories.net/stories/el-capitan-review/),
[MakeUseOf: done with OneNote](https://www.makeuseof.com/im-done-with-onenote-heres-what-im-using-now/),
[XDA: replaced OneNote, Goodnotes and Notability](https://www.xda-developers.com/replaced-onenote-goodnotes-and-notability-with-a-note-taking-app-that-fits-me-better/),
[Tested 11 Mac note apps](https://justtalkingtech.medium.com/best-mac-note-taking-apps-2026-i-tested-11-i-ended-up-back-where-i-started-b588d8ffa706),
[Why I settled on Standard Notes](https://medium.com/tech-diy-hub/my-journey-finding-the-perfect-note-taking-app-why-i-finally-settled-on-standard-notes-cb33022a4be1),
[Dave Rupert: Notion to Obsidian](https://daverupert.com/2025/05/notion-to-obsidian/),
[Hamy: Notion to Obsidian](https://hamy.xyz/blog/2025-09_notion-to-obsidian-for-notes),
[Michael Swengel: Obsidian is frustrating me](https://medium.com/@michaelswengel/obsidian-is-frustrating-me-so-much-4bb43e222648),
[Ink & Switch: Local-first software](https://inkandswitch.com/local-first/).

Industry (weighted lower):
[Forte Labs: requirements for a second-brain notes app](https://fortelabs.com/blog/the-essential-requirements-for-choosing-a-notes-app-as-your-second-brain/),
[Zapier: best note-taking apps](https://zapier.com/blog/best-note-taking-apps),
[Goodnotes: how to choose a notes app](https://www.goodnotes.com/blog/how-to-choose-a-notes-app),
[AppFlowy: best note-taking app](https://appflowy.com/blog/looking-for-the-best-note-taking-app-appflowy).
