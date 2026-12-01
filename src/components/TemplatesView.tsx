// The Templates page: your templates, a gallery of ready-made ones, and the
// settings that decide where templates and daily notes live. Templates are
// kept out of the sidebar and search; this is where they're managed.
import {
  AirplaneTilt,
  BookOpen,
  Buildings,
  CalendarCheck,
  CalendarDot,
  CookingPot,
  FilePlus,
  FileText,
  Kanban,
  MapPin,
  PencilSimple,
  Plus,
  Star,
  SunHorizon,
  Trash,
  User,
  UsersThree,
} from "@phosphor-icons/react";
import { useLayoutEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { play } from "../lib/skins/registry";
import { newPageFromTemplate } from "../lib/vault/daily";
import { useVault } from "../lib/vault/store";
import {
  createTemplate,
  getTemplateSettings,
  installStarter,
  previewFormat,
  STARTERS,
  saveTemplateSettings,
  templateList,
  type TemplateSettings,
} from "../lib/vault/templates";
import { currentFolder } from "../lib/prefs";

type IconC = ComponentType<{ size?: number; weight?: "regular" | "fill" | "duotone" | "bold" }>;
const ICONS: Record<string, IconC> = { User, MapPin, Buildings, UsersThree, Kanban, BookOpen, CookingPot, AirplaneTilt, SunHorizon, CalendarCheck };
export const starterIcon = (name: string): IconC => ICONS[name] ?? FileText;

function useTemplateSettings() {
  const vault = useVault((s) => s.vault);
  const [settings, setSettings] = useState<TemplateSettings | null>(null);
  useLayoutEffect(() => {
    void getTemplateSettings().then(setSettings);
  }, [vault]);
  const save = async (change: Partial<TemplateSettings>) => setSettings(await saveTemplateSettings(change));
  return [settings, save] as const;
}

export function TemplatesView({ mobile = false }: { mobile?: boolean }) {
  const files = useVault((s) => s.files);
  const notes = useVault((s) => s.notes);
  const [settings, save] = useTemplateSettings();
  const templates = useMemo(() => templateList(), [files, notes, settings?.folder]); // eslint-disable-line react-hooks/exhaustive-deps
  const have = new Set(templates.map((t) => t.name.toLowerCase()));
  const starters = STARTERS.filter((s) => !have.has(s.name.toLowerCase()));
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (list.current) void play("listIn", [...list.current.querySelectorAll<HTMLElement>(".tpl-card")].slice(0, 12));
  }, []);

  const s = useVault.getState();
  const open = (path: string) => s.navigate({ kind: "note", path });
  const isDaily = (path: string) => !!settings?.dailyTemplate && path.replace(/\.md$/i, "").toLowerCase().endsWith(settings.dailyTemplate.toLowerCase());

  return (
    <div className="tpl-view" data-mobile={mobile}>
      <header className="tpl-head">
        <h1>Templates</h1>
        <p>
          Pages you start from. They live in <code>{settings?.folder ?? "Templates"}</code> and work in Obsidian too. Type <kbd>/</kbd> in a
          page to drop one in, or press <kbd>⌘⇧N</kbd> for a new page from one.
        </p>
        <button className="tpl-primary" onClick={() => void createTemplate("New template").then(open)}>
          <Plus size={16} weight="bold" /> New template
        </button>
      </header>

      <section className="tpl-section">
        <h2>Your templates</h2>
        {templates.length === 0 ? (
          <p className="tpl-empty">No templates yet. Add one of the ready-made ones below, or start a blank one.</p>
        ) : (
          <div className="tpl-grid" ref={list}>
            {templates.map((t) => (
              <article key={t.path} className="tpl-card">
                <button className="tpl-card-main" onClick={() => open(t.path)} title="Edit this template">
                  <span className="tpl-card-name">
                    {t.name}
                    {isDaily(t.path) && (
                      <span className="tpl-badge">
                        <CalendarDot size={12} weight="fill" /> Daily
                      </span>
                    )}
                  </span>
                  <span className="tpl-card-meta">
                    {t.properties > 0 && `${t.properties} propert${t.properties === 1 ? "y" : "ies"}`}
                    {t.properties > 0 && t.sections.length > 0 && " · "}
                    {t.sections.join(", ")}
                    {t.properties === 0 && t.sections.length === 0 && "Blank"}
                  </span>
                </button>
                <div className="tpl-card-actions">
                  <button
                    className="tpl-action"
                    onClick={() => void newPageFromTemplate(t.path, currentFolder(undefined))}
                    title="New page from this template"
                    aria-label={`New page from ${t.name}`}
                  >
                    <FilePlus size={16} />
                  </button>
                  <button className="tpl-action" onClick={() => open(t.path)} title="Edit" aria-label={`Edit ${t.name}`}>
                    <PencilSimple size={16} />
                  </button>
                  <button
                    className="tpl-action"
                    aria-pressed={isDaily(t.path)}
                    onClick={() => void save({ dailyTemplate: isDaily(t.path) ? "" : t.path.replace(/\.md$/i, "") })}
                    title={isDaily(t.path) ? "Stop using for daily notes" : "Use for daily notes"}
                    aria-label={isDaily(t.path) ? "Stop using for daily notes" : "Use for daily notes"}
                  >
                    <Star size={16} weight={isDaily(t.path) ? "fill" : "regular"} />
                  </button>
                  <button className="tpl-action danger" onClick={() => void s.trash(t.path)} title="Delete" aria-label={`Delete ${t.name}`}>
                    <Trash size={16} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {starters.length > 0 && (
        <section className="tpl-section">
          <h2>Ready-made</h2>
          <p className="tpl-sub">One click adds it to your templates, ready to change.</p>
          <div className="tpl-starters">
            {starters.map((st) => {
              const I = starterIcon(st.icon);
              return (
                <button key={st.id} className="tpl-starter" onClick={() => void installStarter(st.id)}>
                  <span className="tpl-starter-icon">
                    <I size={22} weight="duotone" />
                  </span>
                  <span className="tpl-starter-text">
                    <span className="tpl-starter-name">{st.name}</span>
                    <span className="tpl-starter-desc">{st.description}</span>
                  </span>
                  <Plus size={16} weight="bold" className="tpl-starter-add" />
                </button>
              );
            })}
          </div>
        </section>
      )}

      {settings && <TemplateSettingsForm settings={settings} save={save} templates={templates.map((t) => t.path)} />}
    </div>
  );
}

/** Folder, date formats and daily notes, with live previews. */
function TemplateSettingsForm({
  settings,
  save,
  templates,
}: {
  settings: TemplateSettings;
  save: (c: Partial<TemplateSettings>) => Promise<void>;
  templates: string[];
}) {
  const files = useVault((s) => s.files);
  const folders = useMemo(() => files.filter((f) => f.kind === "folder" && !f.path.split("/").some((p) => p.startsWith("."))).map((f) => f.path), [files]);
  const [draft, setDraft] = useState(settings);
  useLayoutEffect(() => setDraft(settings), [settings]);
  const field = (k: keyof TemplateSettings) => ({
    value: draft[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setDraft({ ...draft, [k]: e.target.value }),
    onBlur: () => draft[k] !== settings[k] && void save({ [k]: draft[k] }),
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => e.key === "Enter" && (e.target as HTMLInputElement).blur(),
  });
  return (
    <section className="tpl-section">
      <h2>Settings</h2>
      <p className="tpl-sub">Shared with Obsidian’s Templates and Daily notes settings.</p>
      <div className="tpl-settings">
        <label className="tpl-row">
          <span className="tpl-row-label">Templates folder</span>
          <input list="tpl-folders" {...field("folder")} placeholder="Templates" />
        </label>
        <label className="tpl-row">
          <span className="tpl-row-label">
            Date format <span className="tpl-hint">{"{{date}}"}</span>
          </span>
          <input {...field("dateFormat")} placeholder="YYYY-MM-DD" />
          <span className="tpl-preview">{previewFormat(draft.dateFormat)}</span>
        </label>
        <label className="tpl-row">
          <span className="tpl-row-label">
            Time format <span className="tpl-hint">{"{{time}}"}</span>
          </span>
          <input {...field("timeFormat")} placeholder="HH:mm" />
          <span className="tpl-preview">{previewFormat(draft.timeFormat || "HH:mm")}</span>
        </label>
        <div className="tpl-divider" />
        <label className="tpl-row">
          <span className="tpl-row-label">Daily notes folder</span>
          <input list="tpl-folders" {...field("dailyFolder")} placeholder="Vault root" />
        </label>
        <label className="tpl-row">
          <span className="tpl-row-label">Daily note name</span>
          <input {...field("dailyFormat")} placeholder="YYYY-MM-DD" />
          <span className="tpl-preview">{previewFormat(draft.dailyFormat)}</span>
        </label>
        <label className="tpl-row">
          <span className="tpl-row-label">Daily template</span>
          <select value={settings.dailyTemplate} onChange={(e) => void save({ dailyTemplate: e.target.value })}>
            <option value="">None</option>
            {templates.map((t) => (
              <option key={t} value={t.replace(/\.md$/i, "")}>
                {t.split("/").pop()!.replace(/\.md$/i, "")}
              </option>
            ))}
          </select>
        </label>
        <datalist id="tpl-folders">
          {folders.map((f) => (
            <option key={f} value={f} />
          ))}
        </datalist>
      </div>
      <p className="tpl-sub">
        Formats use Moment tokens: <code>YYYY</code> year, <code>MM</code> month, <code>DD</code> day, <code>dddd</code> weekday,{" "}
        <code>HH:mm</code> time.
      </p>
    </section>
  );
}
