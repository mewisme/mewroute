import { describe, expect, it } from "vitest";
import { buildDocs, docsPage } from "../src/docs.js";
import type { Manifest } from "../src/resolve.js";

const m: Manifest = {
  version: 1,
  assetsHash: "",
  global: { git: { username: "u", route: "/git" } },
  files: {},
  dirs: {},
  readmes: {},
  scopes: [
    {
      prefix: "",
      dir: "/",
      listing: false,
      headers: {},
      routes: [
        { from: "/ao.ps1", to: "./ao.ps1", type: "rewrite", description: "<b>x</b>" },
        { from: "/secret", to: "./s.md", type: "rewrite", hidden: true },
        { from: "/guide", to: "./guide.md", type: "rewrite", description: "Read me" },
        {
          from: "/tool.{ext}",
          to: "https://x/{ext}",
          type: "redirect",
          description: "A tool",
          params: { ext: { allow: ["sh", "ps1"] } },
        },
        {
          from: "/{repo}.{ext}",
          to: "https://x/{repo}.{ext}",
          type: "redirect",
          params: { ext: { allow: ["sh", "ps1"] } },
        },
        { from: "/files/*", to: "./f", type: "rewrite" },
      ],
    },
    { prefix: "/wrec", dir: "/wrec", listing: false, headers: {}, routes: [{ from: "/", to: "./install.ps1", type: "rewrite" }] },
  ],
};

describe("docs", () => {
  const docs = buildDocs(m);
  const get = (name: string) => docs.find((e) => e.name === name)!;

  it("windows-only route has no posix command", () => {
    expect(get("/ao")).toMatchObject({ windows: "/ao.ps1" });
    expect(get("/ao").posix).toBeUndefined();
  });
  it("allow list expands to both platforms in one entry, description carried over", () => {
    expect(get("/tool")).toMatchObject({ windows: "/tool.ps1", posix: "/tool.sh", description: "A tool" });
  });
  it("installers sorted by name, generic pattern last; wildcards skipped", () => {
    expect(docs.map((e) => e.name)).toEqual(["/ao", "/tool", "/wrec", "/<repo>", "/guide"]);
    expect(get("/<repo>").generic).toBe(true);
  });
  it("route to a .ps1 target is windows even without extension in the URL", () => {
    expect(get("/wrec")).toMatchObject({ windows: "/wrec" });
  });
  it("non-installer routes are plain links after installers", () => {
    expect(docs[docs.length - 1]).toMatchObject({ name: "/guide", link: "/guide", description: "Read me" });
  });
  it("hidden routes are not documented", () => {
    expect(docs.some((e) => e.name === "/secret")).toBe(false);
  });
  it("page uses the request origin and escapes descriptions", () => {
    const html = docsPage(m, "https://get.example");
    expect(html).toContain("irm https://get.example/wrec | iex");
    expect(html).toContain("curl -fsSL https://get.example/tool.sh | sh");
    expect(html).toContain("&lt;b&gt;");
    expect(html).toContain('href="https://github.com/mewisme/mewroute"');
    expect(html).toContain('id="theme"');
  });
});
