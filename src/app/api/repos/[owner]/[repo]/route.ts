import { deleteRepo } from "@/lib/db";
import { requireRepo, route, type RepoParams } from "@/lib/http";
import { buildReport } from "@/lib/report";

export const GET = route(async (_request: Request, context: RepoParams) =>
  Response.json(buildReport(await requireRepo(context))),
);

export const DELETE = route(async (_request: Request, context: RepoParams) => {
  deleteRepo((await requireRepo(context)).data.repo.id);
  return new Response(null, { status: 204 });
});
