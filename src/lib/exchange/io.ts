// Import files into the vault and export pages out of it.
import { backend } from "../backend";
import { useVault, uniqueName } from "../vault/store";
import { attachmentFolder } from "../../components/editor/slashItems";
import { fromPlainText, toDocx, toPlainText } from "./convert";

export type ExportFormat = "md" | "txt" | "docx";

export const EXPORTS: { id: ExportFormat; label: string; hint: string }[] = [
  { id: "md", label: "Markdown", hint: ".md, exactly as stored" },
  { id: "docx", label: "Word document", hint: ".docx, for Word and Pages" },
  { id: "txt", label: "Plain text", hint: ".txt, no formatting" },
];

export const IMPORT_ACCEPT =
  ".md,.markdown,.txt,.text,.docx,text/markdown,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const MIME: Record<ExportFormat, string> = {
  md: "text/markdown",
  txt: "text/plain",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

const LABEL: Record<ExportFormat, string> = { md: "Markdown", txt: "plain text", docx: "a Word document" };

export async function exportNote(path: string, format: ExportFormat) {
  const s = useVault.getState();
  try {
    const content = s.notes[path]?.content ?? (await backend.readText(s.vault!.path, path));
    const title = path.split("/").pop()!.replace(/\.md$/i, "");
    let bytes: Uint8Array;
    if (format === "docx") bytes = new Uint8Array(await (await toDocx(content, title)).arrayBuffer());
    else bytes = new TextEncoder().encode(format === "txt" ? toPlainText(content) : content);
    const saved = await backend.saveFile(`${title}.${format}`, bytes, MIME[format]);
    if (saved) s.toast({ message: `Exported “${title}” as ${LABEL[format]}` });
  } catch (e) {
    s.toast({ message: `Couldn’t export: ${String(e)}`, tone: "error" });
  }
}

/** Ask for files to import (Markdown, text or Word). */
export function pickImport(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.accept = IMPORT_ACCEPT;
    input.onchange = () => resolve([...(input.files ?? [])]);
    input.addEventListener("cancel", () => resolve([]));
    input.click();
  });
}

/** Turn each file into a page in `folder`. Returns the new paths. */
export async function importFiles(files: File[], folder = ""): Promise<string[]> {
  const s = useVault.getState();
  const out: string[] = [];
  for (const f of files) {
    const name = f.name.replace(/\.(md|markdown|txt|text|docx)$/i, "");
    const ext = f.name.split(".").pop()?.toLowerCase();
    try {
      let content: string;
      if (ext === "docx") content = await docxToMarkdown(await f.arrayBuffer(), name);
      else if (ext === "txt" || ext === "text") content = fromPlainText(await f.text());
      else content = (await f.text()).replace(/\r\n?/g, "\n");
      out.push(await s.createNote(folder, name, content));
    } catch (e) {
      s.toast({ message: `Couldn’t import ${f.name}: ${String(e)}`, tone: "error" });
    }
  }
  if (out.length) s.toast({ message: out.length === 1 ? `Imported “${files[0].name}”` : `Imported ${out.length} files` });
  return out;
}

export async function docxToMarkdown(data: ArrayBuffer, name: string): Promise<string> {
  const [{ default: mammoth }, { default: Turndown }, { gfm }] = await Promise.all([
    import("mammoth"),
    import("turndown"),
    import("turndown-plugin-gfm"),
  ]);
  const s = useVault.getState();
  const v = s.vault!;
  const folder = await attachmentFolder();
  const existing = new Set(s.files.map((f) => f.path.toLowerCase()));
  let n = 0;
  // Pictures in the document become attachments, embedded the Obsidian way.
  const convertImage = mammoth.images.imgElement(async (img) => {
    const ext = (img.contentType.split("/")[1] ?? "png").replace("jpeg", "jpg").replace(/\+.*/, "");
    const path = uniqueName(existing, folder, `${name} ${++n}`, `.${ext}`);
    existing.add(path.toLowerCase());
    await backend.writeBinary(v.path, path, new Uint8Array(await img.readAsArrayBuffer()));
    return { src: path };
  });
  const { value: html } = await mammoth.convertToHtml({ arrayBuffer: data }, { convertImage });
  const td = new Turndown({ headingStyle: "atx", bulletListMarker: "-", codeBlockStyle: "fenced", emDelimiter: "*", hr: "---" });
  td.use(gfm);
  td.addRule("embed", {
    filter: "img",
    replacement: (_c, node) => {
      const src = (node as HTMLElement).getAttribute("src") ?? "";
      return src && !src.startsWith("data:") ? `![[${src.split("/").pop()}]]` : "";
    },
  });
  // Word bookmarks are empty anchors; keep only their text.
  td.addRule("anchors", {
    filter: (node) => node.nodeName === "A" && !(node as HTMLElement).getAttribute("href"),
    replacement: (c) => c,
  });
  let out = td.turndown(html).replace(/\n{3,}/g, "\n\n").trim();
  // The page name already is the title; drop a first line that only repeats it.
  const first = out.split("\n", 1)[0].replace(/^#+\s*|[*_]/g, "").trim();
  if (first.toLowerCase() === name.toLowerCase()) out = out.slice(out.indexOf("\n") + 1).trimStart();
  return out + "\n";
}
