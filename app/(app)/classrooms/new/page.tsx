import { PageTitle } from "@/components/stationery/page-title";
import { PageContainer, Panel } from "@/components/shell/page-container";
import { NewClassroomForm } from "@/components/classrooms/new-classroom-form";

export default function NewClassroomPage() {
  return (
    <PageContainer className="max-w-[560px]">
      <PageTitle className="mb-8">New classroom</PageTitle>
      <Panel className="p-6">
        <NewClassroomForm />
      </Panel>
    </PageContainer>
  );
}
