import { notFound } from "next/navigation";
import { Avatar } from "@/components/avatars/avatar";
import { PageTitle } from "@/components/stationery/page-title";
import { PageContainer, Panel } from "@/components/shell/page-container";
import { AVATAR_STATES, BLOB_VARIANTS } from "@/lib/students/types";

/** Dev gallery: every Blob variant in all five states (T3.1). */
export default function AvatarGallery() {
  if (process.env.NODE_ENV !== "development") notFound();
  return (
    <PageContainer className="flex flex-col gap-8">
      <PageTitle>Avatar gallery</PageTitle>
      <Panel className="overflow-x-auto p-6">
        <table>
          <thead>
            <tr>
              <th />
              {AVATAR_STATES.map((s) => (
                <th key={s} className="px-4 pb-4 text-label text-ink-muted">
                  {s}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {BLOB_VARIANTS.map((v, i) => (
              <tr key={v}>
                <td className="pr-4 text-small text-ink-muted">{v}</td>
                {AVATAR_STATES.map((s) => (
                  <td key={s} className="px-4 py-3 text-center">
                    <Avatar avatar={{ style: "blob", variant: v }} state={s} name={`${v} ${s}`} size={64} bobOffset={i * 0.5} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </PageContainer>
  );
}
