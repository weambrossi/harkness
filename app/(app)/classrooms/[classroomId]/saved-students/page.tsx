import { SavedStudentsManager } from "@/components/students/saved-students-manager";
import { listSavedStudents } from "@/lib/server/students";

/** The Teacher's saved students, shared by every classroom. Opened from the classroom's options menu. */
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
  return <SavedStudentsManager saved={saved} />;
}
