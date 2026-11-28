import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AdminTabs } from "@/components/admin/admin-tabs";
import { AppShell } from "@/components/app-shell/app-shell";
import { PageBanner } from "@/components/app-shell/page-banner";
import { requireAdmin } from "@/lib/auth";
import { getCurrentProfile } from "@/lib/profile";

/**
 * (admin): administrators only (FR-11.x). The proxy redirects anonymous
 * visitors; this layout checks the role with is_admin() before rendering,
 * and every admin Server Action checks it again.
 */
export default async function AdminLayout({ children }: LayoutProps<"/">) {
  await requireAdmin();
  const [profile, t] = await Promise.all([getCurrentProfile(), getTranslations("admin")]);
  if (!profile) notFound();
  return (
    <AppShell profile={profile}>
      <PageBanner eyebrow={t("eyebrow")} title={t("title")} />
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 md:px-8">
        <AdminTabs />
        {children}
      </div>
    </AppShell>
  );
}
