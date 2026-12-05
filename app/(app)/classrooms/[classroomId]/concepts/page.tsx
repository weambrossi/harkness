import { listConcepts } from "@/lib/server/concepts/queries";
import { ensureConceptsQueued } from "@/lib/server/concepts/pipeline";
import { listMaterials } from "@/lib/server/material/service";
import { chunkRefs, sourceHref } from "@/lib/server/material/chunkInfo";
import { shortLocator } from "@/lib/material/types";
import { ConceptEditor, type ConceptView } from "@/components/concepts/concept-editor";

export default async function ConceptsPage({ params }: PageProps<"/classrooms/[classroomId]/concepts">) {
  const { classroomId } = await params;
  ensureConceptsQueued(classroomId);
  const concepts = listConcepts(classroomId);
  const materials = listMaterials(classroomId);
  const refs = chunkRefs(concepts.flatMap((c) => c.sourceChunkIds));

  const view: ConceptView[] = concepts.map((c) => ({
    id: c.id,
    title: c.title,
    summary: c.summary,
    isNew: c.isNew,
    subtopics: c.subtopics.map((s) => ({ id: s.id, title: s.title })),
    sources: c.sourceChunkIds
      .map((id) => refs.get(id))
      .filter((r) => r != null)
      .slice(0, 3)
      .map((r) => ({
        href: sourceHref(classroomId, r),
        label: `${r.materialName}${shortLocator(r.locator) ? `, ${shortLocator(r.locator)}` : ""}`,
      })),
  }));

  const working = materials.some(
    (m) =>
      m.status === "uploaded" ||
      m.status === "extracting" ||
      m.conceptsStatus === "running" ||
      (m.status === "extracted" && m.conceptsStatus === "pending"),
  );
  const failed = materials.find((m) => m.conceptsStatus === "failed");

  return (
    <ConceptEditor
      classroomId={classroomId}
      concepts={view}
      hasMaterial={materials.some((m) => m.status === "extracted")}
      working={working}
      failedMessage={failed?.conceptsError ?? null}
    />
  );
}
