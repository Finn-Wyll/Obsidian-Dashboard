import { ArrowSquareOut, File, FileText } from "@phosphor-icons/react";
import MarkdownIt from "markdown-it";
import { useMemo } from "react";
import { backend } from "../../lib/backend";
import { resolveLink } from "../../lib/vault/links";
import { useVault } from "../../lib/vault/store";
import { splitFrontmatter } from "../../lib/markdown/note";
import { BaseView } from "../BaseView";

const IMAGE = /\.(png|jpe?g|gif|webp|svg|bmp|avif|heic)$/i;
const AUDIO = /\.(mp3|wav|m4a|ogg|flac|webm)$/i;
const VIDEO = /\.(mp4|mov|mkv|ogv)$/i;
// Safe preview renderer for transclusions: no raw HTML.
const preview = new MarkdownIt({ html: false, breaks: true, linkify: false });

export function EmbedView({ target, alias, syntax }: { target: string; alias: string; syntax: string }) {
  const vault = useVault((s) => s.vault);
  const files = useVault((s) => s.files);
  const notes = useVault((s) => s.notes);
  const view = useVault((s) => s.view);
  const from = view.kind === "note" ? view.path : "";
  const isUrl = /^[a-z]+:\/\//i.test(target);
  const resolved = useMemo(
    () =>
      isUrl
        ? null
        : resolveLink(
            target,
            from,
            files.filter((f) => f.kind === "file").map((f) => f.path),
          ),
    [target, from, files, isUrl],
  );
  const clean = target.split("#")[0];
  const width = /^\d+(x\d+)?$/.test(alias) ? Number(alias.split("x")[0]) : undefined;

  if (IMAGE.test(clean) || (syntax === "markdown" && isUrl)) {
    const src = isUrl ? target : resolved && vault ? backend.assetUrl(vault.path, resolved) : "";
    if (!src) return <Missing target={target} />;
    return (
      <figure className="embed-image" contentEditable={false}>
        <img src={src} alt={width ? "" : alias} style={width ? { width } : undefined} draggable={false} />
      </figure>
    );
  }
  if (!resolved || !vault) return <Missing target={target} />;
  if (AUDIO.test(resolved)) return <audio className="embed-media" controls src={backend.assetUrl(vault.path, resolved)} />;
  if (VIDEO.test(resolved)) return <video className="embed-media" controls src={backend.assetUrl(vault.path, resolved)} />;
  if (/\.base$/i.test(resolved)) {
    return (
      <div className="embed-base" contentEditable={false}>
        <BaseView path={resolved} embedded />
      </div>
    );
  }
  if (/\.md$/i.test(resolved)) {
    const content = notes[resolved]?.content ?? "";
    const body = sectionOf(splitFrontmatter(content).body, target.includes("#") ? target.slice(target.indexOf("#") + 1) : "");
    const name = resolved.split("/").pop()!.replace(/\.md$/i, "");
    return (
      <div className="embed-note" contentEditable={false}>
        <button className="embed-note-head" onClick={() => useVault.getState().navigate({ kind: "note", path: resolved })}>
          <FileText size={15} /> {name}
          <ArrowSquareOut size={13} className="go" />
        </button>
        <div className="embed-note-body" dangerouslySetInnerHTML={{ __html: preview.render(body.slice(0, 6000)) }} />
      </div>
    );
  }
  return (
    <button className="embed-file" contentEditable={false} onClick={() => void useVault.getState().openInObsidian(resolved)}>
      <File size={18} /> <span>{resolved.split("/").pop()}</span>
      <span className="sub">Open in Obsidian</span>
    </button>
  );
}

function Missing({ target }: { target: string }) {
  return (
    <div className="embed-missing" contentEditable={false}>
      <File size={16} /> “{target}” is not in this vault yet
    </div>
  );
}

/** The part of a note under `# heading` (until the next heading of the same or higher level). */
function sectionOf(body: string, heading: string): string {
  if (!heading || heading.startsWith("^")) return body;
  const lines = body.split("\n");
  const start = lines.findIndex((l) => /^#{1,6}\s/.test(l) && l.replace(/^#+\s*/, "").trim().toLowerCase() === heading.toLowerCase());
  if (start < 0) return body;
  const level = lines[start].match(/^#+/)![0].length;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const m = lines[i].match(/^(#{1,6})\s/);
    if (m && m[1].length <= level) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join("\n");
}
