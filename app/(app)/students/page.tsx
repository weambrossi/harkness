import { PageTitle } from "@/components/stationery/page-title";
import { PageContainer } from "@/components/shell/page-container";
import { SavedStudentsManager } from "@/components/students/saved-students-manager";
import { listSavedStudents } from "@/lib/server/students";

export default function SavedStudentsPage() {
  const saved = listSavedStudents().map((s) => ({
    id: s.id,
    settings: {
      name: s.name,
      avatar: s.avatar,
      persona: s.persona,
      personaNotes: s.personaNotes,
      knowledgeLevel: s.knowledgeLevel,
      voiceId: s.voiceId,
    },
  }));
  return (
    <PageContainer>
      <PageTitle className="mb-8">Saved students</PageTitle>
      <SavedStudentsManager saved={saved} />
    </PageContainer>
  );
}
