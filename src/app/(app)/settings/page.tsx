import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { LogOut } from "lucide-react";
import { PageBanner } from "@/components/app-shell/page-banner";
import { Button } from "@/components/ui/button";
import { logoutAction } from "@/lib/actions/auth";
import { DeactivateAccount } from "@/components/settings/deactivate-account";
import { MyAreaForm } from "@/components/settings/my-area-form";
import { NotificationPreferences } from "@/components/settings/notification-preferences";
import { PreferencesForm } from "@/components/settings/preferences-form";
import { ProfileForm } from "@/components/settings/profile-form";
import { RolesForm } from "@/components/settings/roles-form";
import { SettingsSection } from "@/components/settings/settings-section";
import { VerificationForm } from "@/components/settings/verification-form";
import type { SelfServiceRole } from "@/lib/design/roles";
import type { VerificationStatus } from "@/lib/domain";
import { CHANNELS, DEFAULT_CHANNELS, NOTIFICATION_GROUPS, type Channel, type NotificationGroup } from "@/lib/notifications/types";
import { getCurrentProfile } from "@/lib/profile";
import { navFor } from "@/lib/nav";
import { LOGIN_PATH } from "@/lib/routes";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("settings"))("title") };
}

/**
 * Settings: profile, area, roles, organisation verification (FR-2.1),
 * notification preferences (FR-9.2), language and theme, sign-out and
 * account deactivation.
 */
export default async function SettingsPage() {
  const [t, tNav, profile, supabase] = await Promise.all([getTranslations("settings"), getTranslations("nav"), getCurrentProfile(), createClient()]);
  if (!profile) redirect(LOGIN_PATH);
  const [{ data: here }, { data: prefRows }, { data: org }] = await Promise.all([
    supabase.rpc("my_location"),
    supabase.from("notification_preferences").select("notification_type, channels").eq("user_id", profile.id),
    supabase
      .from("organisations")
      .select("legal_name, registration_number, document_path, verification_status, reviewer_note")
      .eq("owner_id", profile.id)
      .maybeSingle(),
  ]);
  const area = here?.[0];

  // Preferences are stored per type; the UI shows one row per group, using the
  // first saved type in each group (the action always writes a whole group).
  const saved = new Map((prefRows ?? []).map((r) => [r.notification_type, r.channels as Channel[]]));
  const prefs = Object.fromEntries(
    (Object.keys(NOTIFICATION_GROUPS) as NotificationGroup[]).map((g) => {
      const hit = NOTIFICATION_GROUPS[g].map((type) => saved.get(type)).find((c) => c !== undefined);
      return [g, (hit ?? DEFAULT_CHANNELS).filter((c) => (CHANNELS as readonly string[]).includes(c))];
    }),
  ) as Record<NotificationGroup, Channel[]>;
  // Any participant role can belong to an organisation and ask to be verified.
  const isOrg = profile.roles.length > 0;

  return (
    <>
    <PageBanner title={t("title")} />
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 md:px-8">
      {/* Phones have no sidebar: the pages that are not in the bottom tab bar live here. */}
      <nav aria-label={t("more")} className="md:hidden">
        <ul className="grid grid-cols-3 gap-2">
          {navFor(profile.roles, profile.isAdmin)
            .filter((i) => !i.tab)
            .map((i) => (
              <li key={i.href}>
                <Link href={i.href} className="wl-card flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-2xl border border-wl-border bg-wl-surface p-2 text-center text-sm">
                  <i.icon aria-hidden className="size-5 text-wl-lime-text" />
                  {tNav(i.label)}
                </Link>
              </li>
            ))}
        </ul>
      </nav>

      <SettingsSection id="settings-profile" title={t("profile.title")} description={t("profile.description")}>
        <ProfileForm
          email={profile.email}
          defaults={{
            displayName: profile.display_name,
            orgName: profile.org_name ?? "",
            phone: profile.phone ?? "",
            bio: profile.bio ?? "",
            generalLocation: profile.general_location ?? "",
          }}
        />
      </SettingsSection>

      <SettingsSection id="settings-area" title={t("area.title")} description={t("area.description")}>
        <MyAreaForm
          initial={area?.lat != null && area?.lng != null ? { lat: area.lat, lng: area.lng } : null}
          initialLabel={profile.general_location}
        />
      </SettingsSection>

      <SettingsSection id="settings-roles" title={t("roles.title")} description={t("roles.description")}>
        <RolesForm initial={profile.roles.filter((r): r is SelfServiceRole => r !== "admin")} />
      </SettingsSection>

      {isOrg ? (
        <SettingsSection id="settings-verification" title={t("verification.title")} description={t("verification.description")}>
          <VerificationForm
            userId={profile.id}
            current={
              org
                ? {
                    status: org.verification_status as VerificationStatus,
                    legalName: org.legal_name,
                    registrationNumber: org.registration_number ?? "",
                    documentPath: org.document_path,
                    note: org.reviewer_note,
                  }
                : null
            }
          />
        </SettingsSection>
      ) : null}

      <SettingsSection id="settings-notifications" title={t("notifications.title")} description={t("notifications.description")}>
        <NotificationPreferences initial={prefs} hasPhone={Boolean(profile.phone)} />
      </SettingsSection>

      <SettingsSection id="settings-preferences" title={t("preferences.title")}>
        <PreferencesForm />
      </SettingsSection>

      <SettingsSection id="settings-signout" title={t("signOut.title")} description={t("signOut.description")}>
        <form action={logoutAction}>
          <Button type="submit" variant="outline" className="rounded-full">
            <LogOut aria-hidden className="size-4" />
            {t("signOut.button")}
          </Button>
        </form>
      </SettingsSection>

      <SettingsSection id="settings-account" title={t("account.title")} description={t("account.description")} tone="danger">
        <DeactivateAccount />
      </SettingsSection>
    </div>
    </>
  );
}
