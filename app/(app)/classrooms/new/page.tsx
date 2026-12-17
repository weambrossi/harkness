import { PageTitle } from "@/components/stationery/page-title";
import { PageContainer } from "@/components/shell/page-container";
import { NewClassroomForm } from "@/components/classrooms/new-classroom-form";

export default function NewClassroomPage() {
  return (
    <PageContainer className="max-w-[1040px] px-5 pt-10 sm:px-8 sm:pt-12">
      <header className="mb-7 max-w-[600px]">
        <PageTitle>New classroom</PageTitle>
        <p className="mt-2 text-body text-ink-muted">Name it and pick a colour. Everything else can wait.</p>
      </header>
      <NewClassroomForm />
    </PageContainer>
  );
}
