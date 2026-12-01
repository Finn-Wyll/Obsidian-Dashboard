// The editor schema: BlockNote's Notion-style blocks, trimmed to what
// Markdown can store, plus Obsidian callouts, wikilinks, embeds and raw blocks.
import {
  BlockNoteSchema,
  createHeadingBlockSpec,
  defaultBlockSpecs,
  defaultInlineContentSpecs,
  defaultStyleSpecs,
} from "@blocknote/core";
import { createReactBlockSpec, createReactInlineContentSpec } from "@blocknote/react";
import { CaretRight, File, FileText, Function as FunctionIcon, Code, EyeSlash } from "@phosphor-icons/react";
import { useState } from "react";
import { modeFor, useVault } from "../../lib/vault/store";
import { resolveLink } from "../../lib/vault/links";
import { calloutDef, CALLOUTS } from "./callouts";
import { EmbedView } from "./EmbedView";
import { Popover } from "../ui/Popover";

// ---------------------------------------------------------------------------
// Callout

export const CalloutBlock = createReactBlockSpec(
  {
    type: "callout",
    propSchema: {
      calloutType: { default: "note" },
      rawType: { default: "note" },
      fold: { default: "" },
      titled: { default: false },
    },
    content: "inline",
  },
  {
    render: ({ block, editor, contentRef }) => {
      const def = calloutDef(block.props.calloutType);
      const Icon = def.icon;
      // Collapsed callouts open while you are filling them in (no body yet).
      const [open, setOpen] = useState(block.props.fold !== "-" || !block.children?.length);
      const [menu, setMenu] = useState<HTMLElement | null>(null);
      const foldable = block.props.fold === "+" || block.props.fold === "-";
      return (
        <div
          className="callout"
          data-callout={block.props.calloutType}
          data-titled={block.props.titled ? "true" : "false"}
          data-collapsed={foldable && !open ? "true" : "false"}
          style={{ ["--callout-color" as string]: `var(--c-${block.props.calloutType}, var(--c-note))` }}
        >
          <button
            className="callout-icon"
            contentEditable={false}
            title="Change callout type"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => setMenu(e.currentTarget)}
          >
            <Icon size={20} weight="fill" />
          </button>
          <div className="callout-content" ref={contentRef} data-placeholder={block.props.titled ? def.label : ""} />
          {foldable && (
            <button
              className="callout-fold"
              contentEditable={false}
              data-open={open}
              title={open ? "Collapse" : "Expand"}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setOpen((o) => !o)}
            >
              <CaretRight size={14} weight="bold" />
            </button>
          )}
          {menu && (
            <Popover anchor={menu} onClose={() => setMenu(null)} placement="bottom-start">
              <div className="menu" style={{ width: 230 }}>
                <div className="menu-group-label">Callout type</div>
                {CALLOUTS.map((c) => (
                  <button
                    key={c.type}
                    className="menu-item"
                    data-selected={c.type === block.props.calloutType}
                    onClick={() => {
                      editor.updateBlock(block, { props: { calloutType: c.type, rawType: c.type } });
                      setMenu(null);
                    }}
                  >
                    <span className="icon" style={{ color: `var(--c-${c.type})` }}>
                      <c.icon size={18} weight="fill" />
                    </span>
                    <span className="title">{c.label}</span>
                  </button>
                ))}
                <div className="menu-sep" />
                <button
                  className="menu-item"
                  onClick={() => {
                    editor.updateBlock(block, { props: { titled: !block.props.titled } });
                    setMenu(null);
                  }}
                >
                  <span className="icon">
                    <FileText size={18} />
                  </span>
                  <span className="title">{block.props.titled ? "Remove title line" : "Use first line as title"}</span>
                </button>
                <button
                  className="menu-item"
                  onClick={() => {
                    editor.updateBlock(block, { props: { fold: foldable ? "" : "-" } });
                    setOpen(true);
                    setMenu(null);
                  }}
                >
                  <span className="icon">
                    <CaretRight size={18} />
                  </span>
                  <span className="title">{foldable ? "Make always open" : "Make collapsible"}</span>
                </button>
              </div>
            </Popover>
          )}
        </div>
      );
    },
  },
);

// ---------------------------------------------------------------------------
// Embed: ![[file]] and ![alt](url)

export const EmbedBlock = createReactBlockSpec(
  {
    type: "embed",
    propSchema: {
      target: { default: "" },
      alias: { default: "" },
      syntax: { default: "wiki" },
    },
    content: "none",
  },
  {
    render: ({ block }) => <EmbedView target={block.props.target} alias={block.props.alias} syntax={block.props.syntax} />,
  },
);

// ---------------------------------------------------------------------------
// Raw Markdown we keep verbatim: math, comments, HTML.

const RAW_LABEL: Record<string, { label: string; icon: typeof Code }> = {
  math: { label: "Math", icon: FunctionIcon },
  comment: { label: "Hidden comment", icon: EyeSlash },
  html: { label: "HTML", icon: Code },
};

export const RawBlock = createReactBlockSpec(
  {
    type: "rawMarkdown",
    propSchema: { kind: { default: "html" } },
    content: "plain",
  },
  {
    render: ({ block, contentRef }) => {
      const meta = RAW_LABEL[block.props.kind] ?? RAW_LABEL.html;
      return (
        <div className="raw-block" data-kind={block.props.kind}>
          <div className="raw-label" contentEditable={false}>
            <meta.icon size={13} /> {meta.label}
          </div>
          <pre ref={contentRef} />
        </div>
      );
    },
  },
);

// ---------------------------------------------------------------------------
// Inline: [[wikilink]]

function WikiLinkView({ target, alias }: { target: string; alias: string }) {
  const files = useVault((s) => s.files);
  const view = useVault((s) => s.view);
  const from = view.kind === "note" ? view.path : "";
  const resolved = resolveLink(
    target,
    from,
    files.filter((f) => f.kind === "file").map((f) => f.path),
  );
  const heading = target.includes("#") ? target.slice(target.indexOf("#") + 1).replace(/^\^/, "") : "";
  const base = target.split("#")[0].split("/").pop() ?? target;
  const label = alias || (base ? base.replace(/\.md$/i, "") + (heading ? ` › ${heading}` : "") : heading);
  return (
    <span
      className="wikilink"
      data-resolved={resolved ? "true" : "false"}
      title={resolved ? resolved : `${target} (not created yet; click to create)`}
      onMouseDown={(e) => {
        if (e.button !== 0 && e.button !== 1) return;
        e.preventDefault();
        void useVault.getState().openLink(target, from, { mode: modeFor(e) });
      }}
    >
      <File size={15} weight="regular" className="wikilink-icon" />
      <span className="wikilink-text">{label}</span>
    </span>
  );
}

export const WikiLink = createReactInlineContentSpec(
  {
    type: "wikilink",
    propSchema: { target: { default: "" }, alias: { default: "" } },
    content: "none",
  },
  {
    render: ({ inlineContent }) => <WikiLinkView target={inlineContent.props.target} alias={inlineContent.props.alias} />,
  },
);

export const RawInline = createReactInlineContentSpec(
  { type: "rawInline", propSchema: { md: { default: "" } }, content: "none" },
  {
    render: ({ inlineContent }) => (
      <span className="raw-inline" title="Kept as written">
        {inlineContent.props.md}
      </span>
    ),
  },
);

// ---------------------------------------------------------------------------

const { bold, italic, strike, code, backgroundColor } = defaultStyleSpecs;
const { paragraph, bulletListItem, numberedListItem, checkListItem, quote, codeBlock, divider, table } =
  defaultBlockSpecs;

export const schema = BlockNoteSchema.create({
  blockSpecs: {
    paragraph,
    heading: createHeadingBlockSpec({ levels: [1, 2, 3, 4, 5, 6], allowToggleHeadings: false }),
    bulletListItem,
    numberedListItem,
    checkListItem,
    quote,
    codeBlock,
    divider,
    table,
    callout: CalloutBlock(),
    embed: EmbedBlock(),
    rawMarkdown: RawBlock(),
  },
  inlineContentSpecs: {
    ...defaultInlineContentSpecs,
    wikilink: WikiLink,
    rawInline: RawInline,
  },
  // Only styles Markdown can store. Highlight (==x==) rides on backgroundColor.
  styleSpecs: { bold, italic, strike, code, backgroundColor },
});

export type Editor = typeof schema.BlockNoteEditor;
export type EditorBlock = typeof schema.Block;
