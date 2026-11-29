import { notFound } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { AdminTabs } from "@/components/admin/admin-tabs";
import { AppShell } from "@/components/app-shell/app-shell";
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
      <div className="mx-auto max-w-7xl space-y-5 px-4 py-6 md:px-8">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <p className="inline-flex items-center gap-2 text-sm font-semibold text-wl-ink-soft">
            <span aria-hidden className="flex size-8 items-center justify-center rounded-xl bg-wl-inverse text-wl-lime">
              <ShieldCheck className="size-4" />
            </span>
            {t("eyebrow")}
          </p>
          <div className="min-w-0 flex-1">
            <AdminTabs />
          </div>
        </div>
        {children}
      </div>
    </AppShell>
  );
}
