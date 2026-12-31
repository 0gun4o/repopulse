import { toCsv, toMarkdown } from "@/lib/export";
import { ApiError, requireRepo, route, type RepoParams } from "@/lib/http";
import { buildReport, type Report } from "@/lib/report";

const FORMATS: Record<string, { type: string; render: (report: Report) => string }> = {
  json: { type: "application/json", render: (report) => JSON.stringify(report, null, 2) },
  csv: { type: "text/csv", render: toCsv },
  md: { type: "text/markdown", render: toMarkdown },
};

export const GET = route(async (request: Request, context: RepoParams) => {
  const name = new URL(request.url).searchParams.get("format") ?? "json";
  const format = Object.hasOwn(FORMATS, name) ? FORMATS[name] : undefined;
  if (!format) throw new ApiError(400, "invalid_format", "Use format=json, format=csv or format=md.");
  const report = buildReport(await requireRepo(context));
  const file = `${report.repo.fullName.replace("/", "-")}-${report.syncedAt.slice(0, 10)}.${name}`;
  return new Response(format.render(report), {
    headers: {
      "Content-Type": `${format.type}; charset=utf-8`,
      "Content-Disposition": `attachment; filename="${file}"`,
    },
  });
});
