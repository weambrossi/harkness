import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getMaterial, listChunks } from "@/lib/server/material/service";
import { locatorLabel } from "@/lib/material/types";
import { Panel } from "@/components/shell/page-container";
import { ScrollToChunk } from "@/components/material/scroll-to-chunk";
import { cn } from "@/lib/utils";

export default async function MaterialViewerPage({
  params,
  searchParams,
}: PageProps<"/classrooms/[classroomId]/material/[materialId]">) {
  const { classroomId, materialId } = await params;
  const { chunk } = await searchParams;
  const target = typeof chunk === "string" ? chunk : undefined;

  const material = getMaterial(materialId);
  if (!material || material.classroomId !== classroomId) notFound();
  const chunks = listChunks(materialId);
  const mono = material.kind === "code";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <Link
          href={`/classrooms/${classroomId}/material`}
          className="flex items-center gap-1 text-small text-ink-muted hover:text-ink"
        >
          <ArrowLeft size={14} strokeWidth={1.5} /> Material
        </Link>
        <span className="text-ink-faint">/</span>
        <h2 className="truncate text-h2">{material.filename}</h2>
      </div>

      {material.kind === "image" && (
        <Panel className="overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element -- local, user-uploaded file */}
          <img
            src={`/api/classrooms/${classroomId}/material/${materialId}`}
            alt={material.filename}
            className="max-h-[480px] w-full object-contain"
          />
        </Panel>
      )}

      {chunks.length === 0 ? (
        <p className="text-body text-ink-muted">{material.error ?? "No text has been extracted from this file yet."}</p>
      ) : (
        <Panel className="divide-y divide-line">
          {chunks.map((c) => (
            <section
              key={c.id}
              id={`c-${c.id}`}
              className={cn("scroll-mt-24 px-6 py-5", c.id === target && "bg-[color-mix(in_srgb,var(--accent)_22%,transparent)]")}
            >
              <p className="mb-2 text-label text-ink-muted">{locatorLabel(c.locator)}</p>
              <div className={cn("whitespace-pre-wrap break-words", mono ? "font-mono text-small" : "text-body")}>
                {c.text}
              </div>
            </section>
          ))}
        </Panel>
      )}
      {target && <ScrollToChunk id={`c-${target}`} />}
    </div>
  );
}
