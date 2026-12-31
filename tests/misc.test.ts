import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { toCsv, toMarkdown } from "@/lib/export";
import { formatHours } from "@/lib/format";
import { healthScore } from "@/lib/health";
import { parseRepoName } from "@/lib/repo-name";
import type { Report } from "@/lib/report";
import { niceTicks } from "@/lib/ticks";
import { proxy } from "@/proxy";
import { contributor, NOW, repoData } from "./helpers";

describe("parseRepoName", () => {
  it.each([
    ["vercel/next.js", "vercel/next.js"],
    [" https://github.com/vercel/next.js ", "vercel/next.js"],
    ["github.com/vercel/next.js.git", "vercel/next.js"],
    ["https://github.com/vercel/next.js/issues?q=1", "vercel/next.js"],
    ["vercel", null],
    ["a/..", null],
    ["../a", null],
    ["https://github.com.evil.example/a/b", null],
    ["a b/c", null],
  ])("reads %o as %o", (input, expected) => {
    expect(parseRepoName(input)).toBe(expected);
  });
});

describe("exports of hostile text", () => {
  const data = repoData({ contributors: [contributor("=cmd()", [1])] });
  data.repo.description = "a | b\n<img src=x>";
  const report: Report = {
    ...data,
    syncedAt: NOW,
    openIssues: 1,
    downloads: null,
    health: healthScore(data, NOW),
    issues: null,
    pulls: null,
    workItemWindow: null,
    contributorStats: null,
    snapshots: [],
  };

  it("neutralises spreadsheet formulas", () => {
    expect(toCsv(report)).toContain("contributors,'=cmd(),");
  });

  it("escapes Markdown", () => {
    expect(toMarkdown(report)).toContain("a \\| b \\<img src=x\\>");
  });
});

it("formats durations", () => {
  expect([null, 0.5, 5.25, 72].map(formatHours)).toEqual(["Not available", "30 min", "5.3 h", "3 days"]);
});

it("makes round axis ticks that cover the data", () => {
  expect(niceTicks(0, 0)).toEqual([0, 1]);
  expect(niceTicks(0, 3)).toEqual([0, 1, 2, 3]);
  expect(niceTicks(0, 91)).toEqual([0, 50, 100]);
  expect(niceTicks(1010, 1190)).toEqual([1000, 1050, 1100, 1150, 1200]);
});

describe("proxy", () => {
  const send = (headers: Record<string, string>, method = "GET") =>
    proxy(new NextRequest("http://localhost/api/repos", { method, headers })).status;
  const basic = (value: string) => ({ authorization: `Basic ${btoa(value)}` });

  it("asks for the password only when one is set", () => {
    vi.stubEnv("REPOPULSE_PASSWORD", "");
    expect(send({})).toBe(200);
    vi.stubEnv("REPOPULSE_PASSWORD", "pass:word");
    expect([send({}), send(basic("me:wrong")), send(basic("me:pass:word"))]).toEqual([401, 401, 200]);
    expect(send({ authorization: "Bearer pass:word" })).toBe(401);
  });

  it("refuses writes that come from other sites", () => {
    vi.stubEnv("REPOPULSE_PASSWORD", "");
    expect(send({ "sec-fetch-site": "cross-site" }, "POST")).toBe(403);
    expect(send({ "sec-fetch-site": "same-origin" }, "POST")).toBe(200);
    expect(send({}, "POST")).toBe(200);
  });
});
