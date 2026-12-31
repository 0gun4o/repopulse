import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as exportReport } from "@/app/api/repos/[owner]/[repo]/export/route";
import { DELETE as removeRepo, GET as getReport } from "@/app/api/repos/[owner]/[repo]/route";
import { POST as syncOne } from "@/app/api/repos/[owner]/[repo]/sync/route";
import { GET as listAll, POST as addRepo } from "@/app/api/repos/route";
import { POST as syncEverything } from "@/app/api/sync/route";
import { findRepo, listSnapshots } from "@/lib/db";
import { syncRepo } from "@/lib/sync";
import { apiRepo, freshDatabase, happyPath, mockGitHub, type Reply } from "./helpers";

const request = (path = "/", init?: RequestInit) => new Request(`http://localhost${path}`, init);
const context = (owner = "acme", repo = "widget") => ({ params: Promise.resolve({ owner, repo }) });
const add = (repo: unknown) => addRepo(request("/", { method: "POST", body: JSON.stringify({ repo }) }));

/** The usual answers, with some paths replaced. */
const except = (part: string, reply: Reply) => (path: string) => (path.includes(part) ? reply : happyPath(path));

beforeEach(() => {
  freshDatabase();
  vi.stubEnv("GITHUB_TOKEN", "");
  vi.stubEnv("REPOPULSE_PASSWORD", "");
});

describe("tracking repositories", () => {
  it("adds, lists, reads and removes a repository", async () => {
    mockGitHub(happyPath);
    expect((await add("https://github.com/acme/widget")).status).toBe(201);

    const { repos } = await (await listAll()).json();
    expect(repos).toHaveLength(1);
    expect(repos[0]).toMatchObject({ repo: { fullName: "acme/widget", stars: 100 }, openIssues: 11, openPulls: 1 });

    const report = await (await getReport(request(), context("ACME", "Widget"))).json();
    expect(report).toMatchObject({ downloads: null, warnings: [], snapshots: [{ stars: 100, forks: 10 }] });

    expect((await removeRepo(request(), context())).status).toBe(204);
    expect((await getReport(request(), context())).status).toBe(404);
    expect(listSnapshots(1)).toEqual([]);
  });

  it.each(["", "widget", "https://example.com/a/b", 42, null])("rejects %o without calling GitHub", async (input) => {
    const fetch = mockGitHub(happyPath);
    expect((await add(input)).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("explains missing repositories and rate limits", async () => {
    mockGitHub(() => undefined);
    expect((await add("acme/nothing")).status).toBe(404);

    const reset = `${Math.floor(Date.now() / 1000) + 90}`;
    mockGitHub(() => ({ status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": reset } }));
    const limited = await add("acme/widget");
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(60);
    expect((await limited.json()).error.code).toBe("github_rate_limited");
  });

  it("needs a password before it accepts private repositories, and hides them without one", async () => {
    mockGitHub((path) =>
      path === "/repos/acme/widget" ? { body: { ...apiRepo, private: true } } : happyPath(path),
    );
    expect((await add("acme/widget")).status).toBe(403);
    vi.stubEnv("REPOPULSE_PASSWORD", "secret");
    expect((await add("acme/widget")).status).toBe(201);
    vi.stubEnv("REPOPULSE_PASSWORD", "");
    expect((await getReport(request(), context())).status).toBe(404);
    expect((await (await listAll()).json()).repos).toEqual([]);
  });
});

describe("syncing", () => {
  it("keeps earlier data when one section fails, but not in the snapshot", async () => {
    mockGitHub(happyPath);
    await syncRepo("acme/widget");
    mockGitHub(except("/pulls?", { status: 500 }));
    const { warnings } = await (await syncOne(request(), context())).json();
    expect(warnings).toEqual([
      { section: "openPulls", message: "GitHub returned HTTP 500. Showing data from an earlier sync." },
    ]);
    expect(findRepo("acme/widget")?.data.openPulls).toBe(1);
    expect(listSnapshots(1)).toMatchObject([{ stars: 100, openPulls: null, openIssues: null }]);
  });

  it("marks a section as unknown when it has never been fetched", async () => {
    mockGitHub(except("/releases?", { status: 500 }));
    const data = await syncRepo("acme/widget");
    expect(data.releases).toBeNull();
    expect(data.warnings).toEqual([{ section: "releases", message: "GitHub returned HTTP 500." }]);
  });

  it("follows a rename and keeps one entry", async () => {
    mockGitHub(happyPath);
    await syncRepo("acme/widget");
    mockGitHub((path) =>
      path === "/repos/acme/widget"
        ? { body: { ...apiRepo, full_name: "acme/gadget" } }
        : happyPath(path.replace("gadget", "widget")),
    );
    await syncOne(request(), context());
    expect(findRepo("acme/widget")).toBeUndefined();
    expect(findRepo("acme/gadget")?.data.repo.id).toBe(1);
  });

  it("shares the work of simultaneous syncs", async () => {
    const fetch = mockGitHub(happyPath);
    await Promise.all([syncRepo("acme/widget"), syncRepo("Acme/Widget")]);
    const main = fetch.mock.calls.filter(([url]) => new URL(url).pathname === "/repos/acme/widget");
    expect(main).toHaveLength(1);
  });

  it("stops calling GitHub once the rate limit is reached", async () => {
    mockGitHub(happyPath);
    await syncRepo("acme/widget");
    mockGitHub((path) =>
      path === "/repos/acme/other"
        ? { body: { ...apiRepo, id: 2, full_name: "acme/other" } }
        : happyPath(path.replace("other", "widget")),
    );
    await syncRepo("acme/other");
    const fetch = mockGitHub(() => ({ status: 429 }));
    const { results } = await (await syncEverything()).json();
    expect(results).toMatchObject([
      { repo: "acme/other", ok: false },
      { repo: "acme/widget", ok: false },
    ]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("exports", () => {
  const download = (format: string) => exportReport(request(`/?format=${format}`), context());

  it("offers JSON, CSV and Markdown", async () => {
    mockGitHub(happyPath);
    await syncRepo("acme/widget");
    const json = await download("json");
    const csv = await download("csv");
    const markdown = await download("md");
    expect((await json.json()).repo.stars).toBe(100);
    expect(await csv.text()).toContain("acme/widget,");
    expect(await markdown.text()).toContain("| Stars | 100 |");
    expect(csv.headers.get("content-disposition")).toMatch(
      /^attachment; filename="acme-widget-\d{4}-\d\d-\d\d\.csv"$/,
    );
    expect((await download("constructor")).status).toBe(400);
  });
});
