// Docs index page, derived from the manifest at request time (Worker-only; the Go server has no equivalent).
// Every route of every scope becomes one entry; .ps1 -> Windows command, .sh -> POSIX command.
import { escapeHtml } from "./html.js";
import { joinURLPrefix, routeParamNames, type Manifest, type RouteDef } from "./resolve.js";

export type Platform = "windows" | "posix";

export interface DocEntry {
  /** URL path without the .sh/.ps1 suffix, params shown as <name>. */
  name: string;
  /** true when a param has no allow list: the entry documents a pattern, not one URL. */
  generic: boolean;
  /** `description` of the route(s) behind the entry. */
  description?: string;
  windows?: string;
  posix?: string;
  /** Non-installer route: plain link. */
  link?: string;
}

function platformOf(p: string): Platform | null {
  if (p.endsWith(".ps1")) return "windows";
  if (p.endsWith(".sh")) return "posix";
  return null;
}

function strip(p: string): string {
  return p.replace(/\.(ps1|sh)$/, "");
}

/** Concrete URL paths for a route: allow-listed params are expanded, free params become <name>. */
function expand(pattern: string, route: RouteDef): { path: string; generic: boolean }[] {
  let out = [{ path: pattern, generic: false }];
  for (const name of routeParamNames(pattern)) {
    const allow = route.params?.[name]?.allow ?? [];
    const next: typeof out = [];
    for (const o of out) {
      if (allow.length === 0) next.push({ path: o.path.replace(`{${name}}`, `<${name}>`), generic: true });
      else for (const v of allow) next.push({ path: o.path.replace(`{${name}}`, v), generic: o.generic });
    }
    out = next;
  }
  return out;
}

/** One entry per URL name across all scopes; installers first (generic patterns last), plain links after. */
export function buildDocs(m: Manifest): DocEntry[] {
  const byName = new Map<string, DocEntry>();
  for (const scope of m.scopes) {
    for (const route of scope.routes) {
      if (route.hidden) continue;
      if (route.from.includes("*")) continue; // wildcard: nothing concrete to document
      const pattern = joinURLPrefix(scope.prefix, route.from);
      const targetPlatform = route.type === "redirect" ? null : platformOf(route.to);
      for (const { path, generic } of expand(pattern, route)) {
        const key = strip(path);
        const e = byName.get(key) ?? { name: key, generic };
        const platform = platformOf(path) ?? targetPlatform;
        if (platform) e[platform] = path;
        else e.link = path;
        e.generic ||= generic;
        if (route.description && !e.description) e.description = route.description;
        byName.set(key, e);
      }
    }
  }
  const isInstaller = (e: DocEntry) => !!(e.windows || e.posix);
  return [...byName.values()].sort(
    (a, b) =>
      Number(isInstaller(b)) - Number(isInstaller(a)) ||
      Number(a.generic) - Number(b.generic) ||
      a.name.localeCompare(b.name),
  );
}

const REPO_URL = "https://github.com/mewisme/mewroute";

const DARK = "color-scheme:dark;--fg:#e6edf3;--muted:#9198a1;--line:#30363d;--bg:#0d1117;--code:#161b22;--link:#4493f8";

const STYLE = `
:root{color-scheme:light;--fg:#1f2328;--muted:#59636e;--line:#d8dee4;--bg:#fff;--code:#f6f8fa;--link:#0969da}
@media(prefers-color-scheme:dark){:root:not([data-theme]){${DARK}}}
:root[data-theme=dark]{${DARK}}
body{font-family:system-ui,-apple-system,sans-serif;line-height:1.5;max-width:44rem;margin:0 auto;padding:2.5rem 1rem;color:var(--fg);background:var(--bg)}
header{display:flex;justify-content:space-between;align-items:flex-start;gap:1rem}
h1{font-size:1.5rem;margin:0 0 .25rem}
.btn{border:1px solid var(--line);border-radius:6px;padding:.35rem .75rem;font-size:.85rem;color:var(--fg)}
.btn:hover{border-color:var(--muted);text-decoration:none}
button.btn{background:none;font:inherit;font-size:.85rem;cursor:pointer}
.actions{display:flex;gap:.5rem;flex:none}
h2{font-size:.8rem;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin:2rem 0 .75rem}
a{color:var(--link);text-decoration:none}a:hover{text-decoration:underline}
.sub{color:var(--muted);margin:0}
.card{border:1px solid var(--line);border-radius:8px;padding:.9rem 1rem;margin-bottom:.75rem}
.name{font:600 1rem ui-monospace,monospace}
.desc{color:var(--muted);margin:.15rem 0 .6rem}
.row{display:flex;gap:.75rem;align-items:center;margin-top:.4rem}
.tag{flex:none;width:4.2rem;font-size:.75rem;color:var(--muted)}
code{flex:1;min-width:0;font:.85rem ui-monospace,monospace;background:var(--code);padding:.45rem .65rem;border-radius:6px;overflow-x:auto;white-space:nowrap}
ul{list-style:none;padding:0;margin:0}li{padding:.35rem 0;border-bottom:1px solid var(--line)}li:last-child{border:0}
li .desc{display:inline;margin-left:.5rem}
`;

// Theme: auto (follow OS) -> light -> dark, saved in localStorage. The early script avoids a flash.
const THEME_EARLY = `try{var t=localStorage.getItem("theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;
const THEME_TOGGLE = `(function(){var b=document.getElementById("theme"),r=document.documentElement,o=["auto","light","dark"];
function cur(){var t=r.dataset.theme;return t==="light"||t==="dark"?t:"auto"}
function show(){b.textContent="Theme: "+cur()}
b.addEventListener("click",function(){var n=o[(o.indexOf(cur())+1)%3];
if(n==="auto"){delete r.dataset.theme}else{r.dataset.theme=n}
try{n==="auto"?localStorage.removeItem("theme"):localStorage.setItem("theme",n)}catch(e){}show()});show()})();`;

export function docsPage(m: Manifest, origin: string): string {
  const entries = buildDocs(m);
  const installers = entries.filter((e) => e.windows || e.posix);
  const links = entries.filter((e) => !e.windows && !e.posix && e.link);
  const row = (tag: string, c: string) =>
    `<div class="row"><span class="tag">${tag}</span><code>${escapeHtml(c)}</code></div>`;
  let body = `<header><div><h1>${escapeHtml(new URL(origin).host)}</h1><p class="sub">One-line installers</p></div><div class="actions"><button class="btn" id="theme" type="button" title="Switch theme">Theme: auto</button><a class="btn" href="${REPO_URL}" target="_blank" rel="noopener">mewroute on GitHub &rarr;</a></div></header>`;
  if (installers.length > 0) body += "<h2>Install</h2>";
  for (const e of installers) {
    body += `<div class="card"><div class="name">${escapeHtml(e.name)}</div>`;
    if (e.description) body += `<div class="desc">${escapeHtml(e.description)}</div>`;
    if (e.posix) body += row("macOS / Linux", `curl -fsSL ${origin}${e.posix} | sh`);
    if (e.windows) body += row("Windows", `irm ${origin}${e.windows} | iex`);
    body += "</div>";
  }
  if (links.length > 0) {
    body += "<h2>Docs</h2><ul>";
    for (const e of links) {
      body += `<li><a href="${escapeHtml(e.link!)}">${escapeHtml(e.name)}</a>`;
      if (e.description) body += `<span class="desc">${escapeHtml(e.description)}</span>`;
      body += "</li>";
    }
    body += "</ul>";
  }
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(new URL(origin).host)}</title><style>${STYLE}</style><script>${THEME_EARLY}</script></head>
<body>${body}<script>${THEME_TOGGLE}</script></body></html>
`;
}
