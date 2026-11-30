// markdown-it extensions for the Obsidian-specific syntax we need to keep
// structured: [[wikilinks]], ![[embeds]], ==highlights==, $$math$$ blocks and
// %%comment%% blocks.
import type MarkdownIt from "markdown-it";
import type StateInline from "markdown-it/lib/rules_inline/state_inline.mjs";
import type StateBlock from "markdown-it/lib/rules_block/state_block.mjs";

export function splitWikiTarget(inner: string): { target: string; alias: string } {
  // [[target|alias]]. In tables the pipe is escaped as \|.
  const m = inner.match(/^(.*?)(?:\\?\|(.*))?$/s);
  return { target: (m?.[1] ?? inner).trim(), alias: (m?.[2] ?? "").trim() };
}

function wikilinkRule(state: StateInline, silent: boolean): boolean {
  const src = state.src;
  let pos = state.pos;
  let embed = false;
  if (src.charCodeAt(pos) === 0x21 /* ! */) {
    embed = true;
    pos++;
  }
  if (src.charCodeAt(pos) !== 0x5b || src.charCodeAt(pos + 1) !== 0x5b) return false;
  const close = src.indexOf("]]", pos + 2);
  if (close < 0) return false;
  const inner = src.slice(pos + 2, close);
  if (!inner.trim() || inner.includes("\n") || inner.includes("[[")) return false;
  if (!silent) {
    const token = state.push(embed ? "obsidian_embed" : "wikilink", "", 0);
    token.meta = splitWikiTarget(inner);
    token.markup = src.slice(state.pos, close + 2);
  }
  state.pos = close + 2;
  return true;
}

function highlightRule(state: StateInline, silent: boolean): boolean {
  const src = state.src;
  const start = state.pos;
  if (src.charCodeAt(start) !== 0x3d || src.charCodeAt(start + 1) !== 0x3d) return false;
  if (src.charCodeAt(start + 2) === 0x3d) return false;
  const end = src.indexOf("==", start + 2);
  if (end < 0 || end === start + 2) return false;
  const inner = src.slice(start + 2, end);
  if (/^\s|\s$/.test(inner)) return false;
  if (!silent) {
    const oldMax = state.posMax;
    state.push("mark_open", "mark", 1).markup = "==";
    state.pos = start + 2;
    state.posMax = end;
    state.md.inline.tokenize(state);
    state.posMax = oldMax;
    state.push("mark_close", "mark", -1).markup = "==";
  }
  state.pos = end + 2;
  return true;
}

/** Block rule that captures a fenced region (e.g. $$ ... $$) verbatim. */
function fencedRaw(open: string, kind: string) {
  return (state: StateBlock, startLine: number, endLine: number, silent: boolean): boolean => {
    const lineStart = state.bMarks[startLine] + state.tShift[startLine];
    const lineEnd = state.eMarks[startLine];
    const first = state.src.slice(lineStart, lineEnd);
    if (!first.startsWith(open)) return false;
    if (state.sCount[startLine] - state.blkIndent >= 4) return false;
    let line = startLine;
    // Single-line form: $$ x $$ or %% x %%
    const singleLine = first.length >= open.length * 2 && first.trimEnd().endsWith(open) && first.trim() !== open;
    if (!singleLine) {
      line++;
      let found = false;
      for (; line < endLine; line++) {
        const s = state.src.slice(state.bMarks[line] + state.tShift[line], state.eMarks[line]);
        if (s.trimEnd().endsWith(open)) {
          found = true;
          break;
        }
      }
      if (!found) return false;
    }
    if (silent) return true;
    const token = state.push("obsidian_raw", "", 0);
    token.meta = { kind };
    token.content = state.getLines(startLine, line + 1, state.sCount[startLine], false).replace(/\n$/, "");
    token.map = [startLine, line + 1];
    state.line = line + 1;
    return true;
  };
}

export function obsidianPlugin(md: MarkdownIt) {
  md.inline.ruler.before("link", "wikilink", wikilinkRule);
  md.inline.ruler.before("emphasis", "highlight", highlightRule);
  md.block.ruler.before("fence", "math_block", fencedRaw("$$", "math"), {
    alt: ["paragraph", "reference", "blockquote", "list"],
  });
  md.block.ruler.before("fence", "comment_block", fencedRaw("%%", "comment"), {
    alt: ["paragraph", "reference", "blockquote", "list"],
  });
}
