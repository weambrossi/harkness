import { PageTitle } from "@/components/stationery/page-title";
import { PageContainer, Panel } from "@/components/shell/page-container";
import { ThemeToggle } from "@/components/theme-toggle";

// What else belongs in Settings for v1 is an open question (docs/OPEN-QUESTIONS.md #24).
export default function SettingsPage() {
  return (
    <PageContainer>
      <PageTitle className="mb-8">Settings</PageTitle>
      <Panel className="flex items-center justify-between p-6">
        <div>
          <p className="text-h3">Theme</p>
          <p className="text-small text-ink-muted">Follows your system setting unless you pick one.</p>
        </div>
        <div className="w-36">
          <ThemeToggle />
        </div>
      </Panel>
    </PageContainer>
  );
}
