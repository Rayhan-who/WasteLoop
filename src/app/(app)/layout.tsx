import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { LogOut } from "lucide-react";
import { AppShell } from "@/components/app-shell/app-shell";
import { LogoMark } from "@/components/layout/logo";
import { Button } from "@/components/ui/button";
import { logoutAction } from "@/lib/actions/auth";
import { getCurrentProfile } from "@/lib/profile";
import { LOGIN_PATH } from "@/lib/routes";

/**
 * (app): signed-in users only. The proxy already redirects anonymous
 * visitors; this server-side check is the second line of defence, since a
 * proxy must never be the only authorisation layer.
 *
 * Suspended accounts (FR-11.2) see only a notice and a sign-out button. The
 * database enforces the suspension independently (is_active_user() in RLS and
 * every exchange RPC), so this screen is a courtesy, not the guard.
 */
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const profile = await getCurrentProfile();
  if (!profile) redirect(LOGIN_PATH);
  if (profile.is_suspended) {
    const t = await getTranslations("suspended");
    return (
      <main id="main" className="flex min-h-dvh items-center justify-center bg-wl-paper px-4">
        <div className="w-full max-w-md space-y-4 wl-card rounded-3xl border border-wl-border bg-wl-surface p-6 text-center">
          <div className="flex justify-center">
            <LogoMark className="size-10" />
          </div>
          <h1 className="text-xl font-medium">{t("title")}</h1>
          <p className="text-sm text-wl-ink-soft">{t("body")}</p>
          <form action={logoutAction}>
            <Button type="submit" className="rounded-full">
              <LogOut aria-hidden className="size-4" />
              {t("signOut")}
            </Button>
          </form>
        </div>
      </main>
    );
  }
  return <AppShell profile={profile}>{children}</AppShell>;
}
