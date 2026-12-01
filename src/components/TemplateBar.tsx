// Shown above a template while you edit it: what it is, and one-tap
// placeholders that get filled in when the template is used.
import { Stamp } from "@phosphor-icons/react";
import type { Editor } from "./editor/schema";
import { PLACEHOLDERS } from "../lib/vault/templates";

export function TemplateBar({ editor }: { editor: React.RefObject<Editor | null> }) {
  const insert = (token: string) => {
    const ed = editor.current;
    if (!ed) return;
    ed.focus();
    ed.insertInlineContent(token);
  };
  return (
    <div className="tpl-bar" role="note">
      <span className="tpl-bar-label">
        <Stamp size={15} weight="duotone" /> Template
      </span>
      <span className="tpl-bar-hint">Insert:</span>
      <div className="tpl-bar-chips">
        {PLACEHOLDERS.map((p) => (
          <button key={p.token} className="tpl-chip" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(p.token)} title={p.token}>
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}
