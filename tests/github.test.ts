import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchCommunity,
  fetchContributors,
  fetchOpenPulls,
  fetchReleases,
  fetchRepo,
  fetchStarHistory,
  fetchWorkItems,
} from "@/lib/github";
import { apiRepo, daysAgo, mockGitHub, NOW, type Reply } from "./helpers";

const more = { link: '<https://api.github.com/more>; rel="next"' };

beforeEach(() => void vi.stubEnv("GITHUB_TOKEN", ""));

describe("authentication", () => {
  it("sends the token only when there is one", async () => {
    const fetch = mockGitHub(() => ({ body: apiRepo }));
    await fetchRepo("acme/widget");
    vi.stubEnv("GITHUB_TOKEN", "test-token");
    await fetchRepo("acme/widget");
    const sent = fetch.mock.calls.map(([, init]) => new Headers(init?.headers).get("authorization"));
    expect(sent).toEqual([null, "Bearer test-token"]);
  });

  it("never follows a link away from GitHub", async () => {
    vi.stubEnv("GITHUB_TOKEN", "test-token");
    const fetch = mockGitHub(() => ({ body: [], headers: { link: '<https://evil.example/x>; rel="next"' } }));
    await expect(fetchReleases("acme/widget")).rejects.toMatchObject({ kind: "unavailable" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("errors", () => {
  it.each<[Reply, string]>([
    [{ status: 404 }, "not_found"],
    [{ status: 401 }, "bad_token"],
    [{ status: 403, headers: { "x-ratelimit-remaining": "10" } }, "forbidden"],
    [{ status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1782820800" } }, "rate_limited"],
    [{ status: 403, headers: { "retry-after": "60" } }, "rate_limited"],
    [{ status: 429 }, "rate_limited"],
    [{ status: 500 }, "unavailable"],
  ])("classifies %o as %s", async (reply, kind) => {
    mockGitHub(() => reply);
    await expect(fetchRepo("acme/widget")).rejects.toMatchObject({ kind });
  });

  it("reports network failures", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    await expect(fetchRepo("acme/widget")).rejects.toMatchObject({ kind: "unavailable" });
  });
});

describe("sections", () => {
  it("reads the number of open pull requests from the last page link", async () => {
    const link =
      '<https://api.github.com/x?per_page=1&page=2>; rel="next", <https://api.github.com/x?per_page=1&page=394>; rel="last"';
    mockGitHub(() => ({ body: [{}], headers: { link } }));
    expect(await fetchOpenPulls("acme/widget")).toBe(394);
    mockGitHub(() => ({ body: [] }));
    expect(await fetchOpenPulls("acme/widget")).toBe(0);
  });

  it("finds issue template folders the community profile misses", async () => {
    const profile = { body: { files: { readme: {}, issue_template: null } } };
    mockGitHub((path) => {
      if (path.includes("/community/")) return profile;
      if (path === "/repos/acme/.github/contents/.github/ISSUE_TEMPLATE") return { body: [] };
    });
    expect(await fetchCommunity("acme/widget")).toMatchObject({ readme: true, license: false, issueTemplate: true });
    mockGitHub((path) => (path.includes("/community/") ? profile : undefined));
    expect(await fetchCommunity("acme/widget")).toMatchObject({ issueTemplate: false });
  });

  it("stops reading issues at the 91-day limit", async () => {
    const fetch = mockGitHub(() => ({
      body: [
        { created_at: daysAgo(1), closed_at: null },
        { created_at: daysAgo(5), closed_at: daysAgo(4), pull_request: { merged_at: daysAgo(4) } },
        { created_at: daysAgo(200), closed_at: null },
      ],
      headers: more,
    }));
    const window = await fetchWorkItems("acme/widget", new Date(NOW));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(window).toMatchObject({ truncated: false, since: daysAgo(91) });
    expect(window.items.map((item) => [item.kind, item.mergedAt])).toEqual([
      ["issue", null],
      ["pull", daysAgo(4)],
    ]);
  });

  it("marks the window as truncated when the page limit is reached", async () => {
    const fetch = mockGitHub(() => ({ body: [{ created_at: daysAgo(3), closed_at: null }], headers: more }));
    const window = await fetchWorkItems("acme/widget", new Date(NOW));
    expect(window).toMatchObject({ truncated: true, since: daysAgo(3) });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("skips drafts and adds up asset downloads", async () => {
    const release = {
      name: "",
      tag_name: "v1",
      html_url: "",
      published_at: daysAgo(2),
      draft: false,
      prerelease: false,
      assets: [{ download_count: 2 }, { download_count: 3 }],
    };
    mockGitHub(() => ({ body: [{ ...release, draft: true, published_at: null }, release] }));
    const { items } = await fetchReleases("acme/widget");
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: "v1", assetCount: 2, downloads: 5 });
  });

  it("returns star history oldest first", async () => {
    const body = [
      { week: 1782000000, total: 2 },
      { week: 1781395200, total: 9 },
    ];
    mockGitHub(() => ({ body }));
    const history = await fetchStarHistory("acme/widget");
    expect(history.complete).toBe(true);
    expect(history.weeks.map((week) => week.count)).toEqual([9, 2]);
  });

  it("retries while GitHub computes statistics, then gives up", async () => {
    vi.useFakeTimers();
    try {
      let calls = 0;
      mockGitHub(() => (++calls < 3 ? { status: 202, body: {} } : { body: [] }));
      const success = fetchContributors("acme/widget");
      await vi.runAllTimersAsync();
      expect(await success).toEqual([]);

      mockGitHub(() => ({ status: 202, body: {} }));
      const failure = expect(fetchContributors("acme/widget")).rejects.toMatchObject({ kind: "pending" });
      await vi.runAllTimersAsync();
      await failure;
    } finally {
      vi.useRealTimers();
    }
  });
});
