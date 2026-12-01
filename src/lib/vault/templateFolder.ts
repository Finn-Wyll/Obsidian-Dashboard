// Where the vault keeps its templates. A tiny module of its own so search,
// the graph and the sidebar can hide that folder without import cycles.
let folder = "Templates";

export function setTemplateFolder(f: string) {
  folder = f.replace(/^\/+|\/+$/g, "") || "Templates";
}

export function templateFolder() {
  return folder;
}

/** True for the templates folder and everything inside it. */
export function isTemplatePath(path: string) {
  const f = folder.toLowerCase();
  const p = path.toLowerCase();
  return p === f || p.startsWith(f + "/");
}
