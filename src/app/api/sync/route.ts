import { route } from "@/lib/http";
import { syncAll } from "@/lib/sync";

export const POST = route(async () => Response.json({ results: await syncAll() }));
