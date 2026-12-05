import { createId } from "@paralleldrive/cuid2";
import { saveUpload } from "@/lib/server/files";
import { extensionOf, IMAGE_MIME } from "@/lib/material/fileKinds";

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

/** Upload a photo avatar; returns its stored path for AvatarSpec { style: "photo" }. */
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "No image uploaded." }, { status: 400 });
  const ext = extensionOf(file.name);
  if (!IMAGE_MIME[ext]) return Response.json({ error: "Use a PNG, JPG, WebP, or GIF image." }, { status: 400 });
  if (file.size > MAX_AVATAR_BYTES) return Response.json({ error: "Use an image under 5 MB." }, { status: 400 });
  const path = await saveUpload("avatars", `${createId()}.${ext}`, new Uint8Array(await file.arrayBuffer()));
  return Response.json({ path }, { status: 201 });
}
