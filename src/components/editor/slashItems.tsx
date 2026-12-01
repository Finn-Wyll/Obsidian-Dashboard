import { insertOrUpdateBlockForSlashMenu } from "@blocknote/core";
import { SuggestionMenu } from "@blocknote/core/extensions";
import {
  ArrowSquareOut,
  CaretCircleRight,
  CheckSquare,
  Code,
  Database,
  EyeSlash,
  FilePlus,
  Function as FunctionIcon,
  Image,
  Link,
  ListBullets,
  ListNumbers,
  Minus,
  Paperclip,
  Quotes,
  Stamp,
  Table,
  TextAa,
  TextHOne,
  TextHThree,
  TextHTwo,
  TextHFour,
  Lightbulb,
} from "@phosphor-icons/react";
import type { JSX } from "react";
import { backend } from "../../lib/backend";
import { newBaseYaml } from "../../lib/bases/base";
import { currentFolder, prefs } from "../../lib/prefs";
import { templateBlocks, templateName, templatesNow } from "../../lib/vault/daily";
import { formatDate } from "../../lib/vault/periodic";
import { linkTarget, useVault } from "../../lib/vault/store";
import type { Editor } from "./schema";
import { linkMode } from "./linkMode";

export type SlashItem = {
  id: string;
  title: string;
  group: string;
  aliases: string[];
  hint?: string;
  icon: JSX.Element;
  onItemClick: () => void;
};

const RECENT_KEY = "inkwell.recentBlocks";

export function recentIds(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
  } catch {
    return [];
  }
}

function remember(id: string) {
  try {
    const next = [id, ...recentIds().filter((x) => x !== id)].slice(0, 4);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

const ic = (C: typeof TextAa) => <C size={19} weight="regular" />;

function currentNote(): string {
  const v = useVault.getState().view;
  return v.kind === "note" ? v.path : "";
}

function noteFolder(): string {
  return currentFolder(currentNote());
}

/** Where Obsidian is configured to put new attachments. */
export async function attachmentFolder(): Promise<string> {
  const v = useVault.getState().vault;
  if (!v) return "";
  try {
    const cfg = JSON.parse((await backend.readConfig(v.path, "app.json")) ?? "{}");
    const setting: string = cfg.attachmentFolderPath ?? "/";
    if (setting === "/" || setting === "") return "";
    if (setting.startsWith("./")) {
      const sub = setting.slice(2);
      return [noteFolder(), sub].filter(Boolean).join("/");
    }
    return setting.replace(/^\/|\/$/g, "");
  } catch {
    return "";
  }
}

function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.addEventListener("cancel", () => resolve(null));
    input.click();
  });
}

/** Saves a file into the vault's attachment folder (Obsidian's setting) and returns its path. */
export async function saveAttachment(file: File): Promise<string> {
  const v = useVault.getState().vault!;
  const folder = await attachmentFolder();
  const existing = new Set(useVault.getState().files.map((f) => f.path.toLowerCase()));
  // Clipboard images arrive as "image.png"; name them like Obsidian does.
  let name = file.name;
  if (!name || /^image\.\w+$/i.test(name)) {
    const ext = (file.type.split("/")[1] ?? "png").replace("jpeg", "jpg").replace(/\+.*/, "");
    name = `Pasted image ${formatDate(new Date(), "YYYYMMDDHHmmss")}.${ext}`;
  }
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  let path = [folder, name].filter(Boolean).join("/");
  for (let i = 1; existing.has(path.toLowerCase()); i++) path = [folder, `${stem} ${i}${ext}`].filter(Boolean).join("/");
  await backend.writeBinary(v.path, path, new Uint8Array(await file.arrayBuffer()));
  await useVault.getState().refreshFiles();
  return path;
}

/** Saves files and adds them as embeds after the block with the caret. */
export async function insertFiles(editor: Editor, files: File[]) {
  if (!files.length || !useVault.getState().vault) return;
  let at = editor.getTextCursorPosition().block;
  for (const file of files) {
    const path = await saveAttachment(file);
    const block = { type: "embed", props: { target: linkTarget(path), alias: "", syntax: "wiki" } };
    const empty = at.type === "paragraph" && !(at.content as unknown[] | undefined)?.length;
    if (empty) {
      editor.replaceBlocks([at], [block] as never);
      at = editor.getTextCursorPosition().block;
    } else {
      const [added] = editor.insertBlocks([block] as never, at, "after");
      at = added as typeof at;
    }
  }
}

async function insertAttachment(editor: Editor, accept: string) {
  const file = await pickFile(accept);
  if (!file || !useVault.getState().vault) return;
  const path = await saveAttachment(file);
  insertOrUpdateBlockForSlashMenu(editor, { type: "embed", props: { target: linkTarget(path), alias: "", syntax: "wiki" } });
}

function openLinkMenu(editor: Editor, embed: boolean) {
  linkMode.embed = embed;
  editor.insertInlineContent("[[");
  editor.getExtension(SuggestionMenu)?.openSuggestionMenu("[[", { deleteTriggerCharacter: true, ignoreQueryLength: true });
}

export function getSlashItems(editor: Editor): SlashItem[] {
  const block = (type: string, props?: Record<string, unknown>) => () =>
    insertOrUpdateBlockForSlashMenu(editor, { type, props } as never);

  const items: Omit<SlashItem, "onItemClick">[] & { run: () => void }[] = [
    { id: "text", title: "Text", group: "Basic blocks", aliases: ["paragraph", "p", "plain"], icon: ic(TextAa), run: block("paragraph") },
    { id: "h1", title: "Heading 1", group: "Basic blocks", aliases: ["h1", "heading1", "title", "big"], hint: "#", icon: ic(TextHOne), run: block("heading", { level: 1 }) },
    { id: "h2", title: "Heading 2", group: "Basic blocks", aliases: ["h2", "heading2", "subtitle"], hint: "##", icon: ic(TextHTwo), run: block("heading", { level: 2 }) },
    { id: "h3", title: "Heading 3", group: "Basic blocks", aliases: ["h3", "heading3"], hint: "###", icon: ic(TextHThree), run: block("heading", { level: 3 }) },
    { id: "h4", title: "Heading 4", group: "Basic blocks", aliases: ["h4", "heading4"], hint: "####", icon: ic(TextHFour), run: block("heading", { level: 4 }) },
    { id: "bullet", title: "Bulleted list", group: "Basic blocks", aliases: ["ul", "bullet", "unordered", "list", "-"], hint: "-", icon: ic(ListBullets), run: block("bulletListItem") },
    { id: "number", title: "Numbered list", group: "Basic blocks", aliases: ["ol", "ordered", "numbers", "1."], hint: "1.", icon: ic(ListNumbers), run: block("numberedListItem") },
    { id: "todo", title: "To-do list", group: "Basic blocks", aliases: ["todo", "task", "check", "checkbox", "[]"], hint: "[]", icon: ic(CheckSquare), run: block("checkListItem") },
    {
      id: "toggle",
      title: "Toggle",
      group: "Basic blocks",
      aliases: ["toggle", "collapse", "fold", "details", "dropdown"],
      icon: ic(CaretCircleRight),
      run: () => block("callout", { calloutType: "note", rawType: "note", fold: prefs().toggleCollapsed ? "-" : "+", titled: true })(),
    },
    { id: "quote", title: "Quote", group: "Basic blocks", aliases: ["quote", "blockquote", "citation"], hint: ">", icon: ic(Quotes), run: block("quote") },
    {
      id: "callout",
      title: "Callout",
      group: "Basic blocks",
      aliases: ["callout", "note", "info", "tip", "warning", "admonition", "box"],
      icon: ic(Lightbulb),
      run: () => {
        const p = prefs();
        block("callout", { calloutType: p.calloutType, rawType: p.calloutType, fold: p.calloutFold, titled: p.calloutTitled || p.calloutFold !== "" })();
      },
    },
    { id: "divider", title: "Divider", group: "Basic blocks", aliases: ["divider", "hr", "line", "separator", "---"], hint: "---", icon: ic(Minus), run: block("divider") },
    {
      id: "page",
      title: "Page",
      group: "Pages",
      aliases: ["page", "new page", "subpage", "note", "create"],
      icon: ic(FilePlus),
      run: async () => {
        const s = useVault.getState();
        const path = await s.createNote(noteFolder(), "Untitled");
        editor.insertInlineContent([{ type: "wikilink", props: { target: linkTarget(path), alias: "" } }, " "] as never);
        // Give the editor a beat to save the link before leaving the page.
        setTimeout(() => s.navigate({ kind: "note", path }), 450);
      },
    },
    { id: "link", title: "Link to page", group: "Pages", aliases: ["link", "mention", "wikilink", "[["], hint: "[[", icon: ic(Link), run: () => openLinkMenu(editor, false) },
    { id: "embedPage", title: "Embed page", group: "Pages", aliases: ["embed", "transclude", "include", "![["], icon: ic(ArrowSquareOut), run: () => openLinkMenu(editor, true) },
    { id: "image", title: "Image", group: "Media", aliases: ["image", "picture", "photo", "img"], icon: ic(Image), run: () => void insertAttachment(editor, "image/*") },
    { id: "file", title: "File", group: "Media", aliases: ["file", "attachment", "pdf", "upload"], icon: ic(Paperclip), run: () => void insertAttachment(editor, "*/*") },
    ...templatesNow().map((t) => ({
      id: `template:${t}`,
      title: templateName(t),
      group: "Templates",
      aliases: ["template", "tpl", templateName(t).toLowerCase()],
      icon: ic(Stamp),
      run: async () => {
        const at = editor.getTextCursorPosition().block;
        const blocks = await templateBlocks(t, currentNote());
        if (!blocks.length) return;
        const empty = at.type === "paragraph" && !(at.content as unknown[] | undefined)?.length;
        if (empty) editor.replaceBlocks([at], blocks as never);
        else editor.insertBlocks(blocks as never, at, "after");
      },
    })),
    { id: "table", title: "Table", group: "Advanced", aliases: ["table", "grid", "rows"], icon: ic(Table), run: block("table") },
    {
      id: "database",
      title: "Database",
      group: "Advanced",
      aliases: ["database", "base", "bases", "db", "board", "gallery"],
      icon: ic(Database),
      run: async () => {
        const s = useVault.getState();
        const v = s.vault;
        if (!v) return;
        const parent = noteFolder();
        const existing = new Set(s.files.map((f) => f.path.toLowerCase()));
        let name = "Database";
        for (let i = 1; existing.has([parent, name].filter(Boolean).join("/").toLowerCase()) || existing.has([parent, name + ".base"].filter(Boolean).join("/").toLowerCase()); i++) name = `Database ${i}`;
        const folder = [parent, name].filter(Boolean).join("/");
        await s.createFolder(parent, name);
        const basePath = `${folder}.base`;
        await backend.writeText(v.path, basePath, newBaseYaml(folder, ["status", "tags"]));
        await s.refreshFiles();
        const notes = { ...useVault.getState().notes };
        notes[basePath] = { path: basePath, content: newBaseYaml(folder, ["status", "tags"]), mtime: Date.now(), links: [], tags: [] };
        useVault.setState({ notes });
        insertOrUpdateBlockForSlashMenu(editor, { type: "embed", props: { target: linkTarget(basePath), alias: "", syntax: "wiki" } } as never);
      },
    },
    { id: "code", title: "Code", group: "Advanced", aliases: ["code", "snippet", "pre", "```"], hint: "```", icon: ic(Code), run: block("codeBlock") },
    {
      id: "math",
      title: "Math equation",
      group: "Advanced",
      aliases: ["math", "latex", "equation", "formula", "$$"],
      hint: "$$",
      icon: ic(FunctionIcon),
      run: () => insertOrUpdateBlockForSlashMenu(editor, { type: "rawMarkdown", props: { kind: "math" }, content: "$$\n\n$$" } as never),
    },
    {
      id: "comment",
      title: "Hidden comment",
      group: "Advanced",
      aliases: ["comment", "hidden", "private", "%%"],
      hint: "%%",
      icon: ic(EyeSlash),
      run: () => insertOrUpdateBlockForSlashMenu(editor, { type: "rawMarkdown", props: { kind: "comment" }, content: "%%\n\n%%" } as never),
    },
  ] as never;

  return (items as unknown as (Omit<SlashItem, "onItemClick"> & { run: () => void })[]).map(({ run, ...item }) => ({
    ...item,
    onItemClick: () => {
      remember(item.id);
      run();
    },
  }));
}

/** Fuzzy-ish filter: prefix/word matches on title and aliases, Notion style. */
export function filterSlashItems(items: SlashItem[], query: string): SlashItem[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    const recent = recentIds()
      .map((id) => items.find((i) => i.id === id))
      .filter(Boolean) as SlashItem[];
    return [...recent.map((r) => ({ ...r, group: "Suggested" })), ...items];
  }
  const compact = q.replace(/\s+/g, "");
  const score = (i: SlashItem) => {
    const title = i.title.toLowerCase();
    const names = [title, ...i.aliases.map((a) => a.toLowerCase())];
    if (names.some((n) => n === q || n.replace(/\s+/g, "") === compact)) return 0;
    if (names.some((n) => n.startsWith(q) || n.replace(/\s+/g, "").startsWith(compact))) return 1;
    if (title.split(/\s+/).some((w) => w.startsWith(q))) return 2;
    if (names.some((n) => n.includes(q))) return 3;
    return -1;
  };
  return items
    .map((i) => [i, score(i)] as const)
    .filter(([, s]) => s >= 0)
    .sort((a, b) => a[1] - b[1])
    .map(([i]) => ({ ...i, group: "Best matches" }));
}
