import path from "node:path";
import { readUpload } from "@/lib/server/files";
import { extensionOf, IMAGE_MIME } from "@/lib/material/fileKinds";

export async function GET(_req: Request, ctx: RouteContext<"/api/avatars/[file]">) {
  const { file } = await ctx.params;
  const name = path.basename(file);
  const type = IMAGE_MIME[extensionOf(name)];
  if (!type || name !== file) return new Response("Not found", { status: 404 });
  try {
    const bytes = await readUpload(path.join("uploads", "avatars", name));
    return new Response(new Uint8Array(bytes), { headers: { "Content-Type": type, "Cache-Control": "private, max-age=86400" } });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
