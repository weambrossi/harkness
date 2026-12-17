import { PageTitle } from "@/components/stationery/page-title";
import { PageContainer } from "@/components/shell/page-container";
import { NewClassroomWizard } from "@/components/classrooms/new-classroom-wizard";
import { listPresets, listSavedStudents } from "@/lib/server/students";
import { DEFAULT_CLASS } from "@/db/seed/presets";

export default function NewClassroomPage() {
  const pick = (source: "preset" | "saved") => (s: ReturnType<typeof listPresets>[number]) => ({
    id: s.id,
    source,
    name: s.name,
    avatar: s.avatar,
    persona: s.persona,
    personaNotes: s.personaNotes,
    knowledgeLevel: s.knowledgeLevel,
  });

  return (
    <PageContainer className="max-w-[860px]">
      <PageTitle className="mb-8">New classroom</PageTitle>
      <NewClassroomWizard
        students={[...listPresets().map(pick("preset")), ...listSavedStudents().map(pick("saved"))]}
        defaultPicks={DEFAULT_CLASS}
      />
    </PageContainer>
  );
}
