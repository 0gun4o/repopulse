import { requireRepo, route, type RepoParams } from "@/lib/http";
import { syncRepo } from "@/lib/sync";

export const POST = route(async (_request: Request, context: RepoParams) => {
  const stored = await requireRepo(context);
  const { repo, warnings } = await syncRepo(stored.data.repo.fullName);
  return Response.json({ repo: repo.fullName, warnings });
});
