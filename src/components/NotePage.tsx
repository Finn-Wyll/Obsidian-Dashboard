import { FindBar } from "./FindBar";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { parseNote, serializeBody, stringifyProperties, type Properties } from "../lib/markdown/note";
import { useVault } from "../lib/vault/store";
import { play } from "../lib/skins/registry";
import { NoteEditor } from "./editor/NoteEditor";
import type { Editor } from "./editor/schema";
import { PropertiesPanel } from "./Properties";
import { BaseView } from "./BaseView";

export const saveState = { listeners: new Set<(s: string) => void>(), value: "" };
function setSaveState(s: string) {
  saveState.value = s;
  saveState.listeners.forEach((l) => l(s));
}

function compose(frontmatterRaw: string, body: string) {
  return frontmatterRaw.trim() ? `---\n${frontmatterRaw.replace(/\n$/, "")}\n---\n${body}` : body;
}

export function NotePage({
  path,
  mobile = false,
  editorOut,
  active = true,
}: {
  path: string;
  mobile?: boolean;
  editorOut?: (e: Editor | null) => void;
  /** In a split, only the side being edited listens for ⌘F. */
  active?: boolean;
}) {
  const note = useVault((s) => s.notes[path]);
  const external = useVault((s) => s.externalVersion[path] ?? 0);
  const pageRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<Editor | null>(null);

  // Parse once per open (and again when the file changes outside the app).
  // A rename keeps this component (and the editor) alive; only re-parse for outside edits.
  const parsed = useMemo(() => (note ? parseNote(note.content) : null), [external, note === undefined]); // eslint-disable-line react-hooks/exhaustive-deps
  const baseline = useMemo(() => (parsed ? serializeBody(parsed.blocks) : ""), [parsed]);

  const fm = useRef({ raw: parsed?.frontmatterRaw ?? "", props: parsed?.properties ?? {} });
  const body = useRef(parsed?.body ?? "");
  const [props, setProps] = useState<Properties>(parsed?.properties ?? {});
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    fm.current = { raw: parsed?.frontmatterRaw ?? "", props: parsed?.properties ?? {} };
    body.current = parsed?.body ?? "";
    setProps(parsed?.properties ?? {});
  }, [parsed]);

  useLayoutEffect(() => {
    // On phones the navigation stack provides the transition.
    if (!mobile) void play("pageIn", pageRef.current);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    editorOut?.(editorRef.current);
    return () => editorOut?.(null);
  });

  const flush = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    const content = compose(fm.current.raw, body.current);
    void useVault
      .getState()
      .saveNote(pathRef.current, content)
      .then(() => setSaveState("Saved"));
  };
  const schedule = () => {
    setSaveState("Saving…");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 350);
  };
  // Never lose the last keystrokes when switching notes.
  const pathRef = useRef(path);
  pathRef.current = path;
  useEffect(() => () => void (timer.current !== undefined && flush()), []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!note || !parsed) return <div className="page muted">This note is no longer in the vault.</div>;

  if (/\.base$/i.test(path)) {
    return (
      <div className="page" ref={pageRef}>
        <Title path={path} onEnter={() => {}} />
        <div className="page-base">
          <BaseView path={path} />
        </div>
      </div>
    );
  }

  const onBody = (md: string) => {
    // Unchanged blocks keep the file byte-for-byte as it was.
    const next = md === baseline ? parsed.body : md ? md + "\n" : "";
    if (next === body.current) return;
    body.current = next;
    schedule();
  };

  const onProps = (p: Properties) => {
    setProps(p);
    fm.current = { raw: parsed.frontmatterInvalid ? fm.current.raw : stringifyProperties(fm.current.raw, p), props: p };
    schedule();
  };

  return (
    <div className="page" ref={pageRef}>
      {active && <FindBar root={pageRef} />}
      <Title path={path} onEnter={() => editorRef.current?.focus()} />
      <div className="page-meta">
        {parsed.frontmatterInvalid ? (
          <div className="raw-fm" title="This frontmatter is not valid YAML, so it is left untouched.">
            {parsed.frontmatterRaw}
          </div>
        ) : (
          (Object.keys(props).length > 0 || note.content.length === 0) && (
            <PropertiesPanel properties={props} onChange={onProps} />
          )
        )}
      </div>
      <NoteEditor
        key={external}
        path={path}
        blocks={parsed.blocks}
        onChange={onBody}
        editorRef={editorRef}
        mobile={mobile}
      />
    </div>
  );
}

/** Notion's big page title. It is the file name, so editing it renames the note. */
function Title({ path, onEnter }: { path: string; onEnter: () => void }) {
  const name = path.split("/").pop()!.replace(/\.(md|base)$/i, "");
  const ext = path.match(/\.(md|base)$/i)?.[0] ?? ".md";
  const [value, setValue] = useState(name === "Untitled" ? "" : name);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => setValue(name.startsWith("Untitled") ? "" : name), [name]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + "px";
  }, [value]);
  useEffect(() => {
    if (name.startsWith("Untitled")) ref.current?.focus();
  }, [path]); // eslint-disable-line react-hooks/exhaustive-deps

  const commit = async () => {
    const clean = value.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim();
    if (!clean || clean === name) {
      if (!clean) setValue(name.startsWith("Untitled") ? "" : name);
      return;
    }
    const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/") + 1) : "";
    await useVault.getState().move(path, `${folder}${clean}${ext}`);
  };

  return (
    <textarea
      ref={ref}
      className="page-title"
      rows={1}
      value={value}
      placeholder="Untitled"
      spellCheck={false}
      aria-label="Page title"
      onChange={(e) => setValue(e.target.value.replace(/\n/g, ""))}
      onBlur={() => void commit()}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          void commit();
          onEnter();
        }
      }}
    />
  );
}
