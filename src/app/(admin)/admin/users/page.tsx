import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { AdminAction } from "@/components/admin/admin-action";
import { completeRemovalRequestAction, setSuspendedAction } from "@/lib/actions/admin";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("admin.tabs"))("users") };
}

/** FR-11.2 users: search, suspend / reinstate; and open data-removal requests. */
export default async function AdminUsersPage({ searchParams }: PageProps<"/admin/users">) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 80).replace(/[%_,()]/g, "") : "";
  const onlySuspended = params.filter === "suspended";
  const [t, tRoles, format, supabase, me] = await Promise.all([
    getTranslations("admin.users"),
    getTranslations("roles"),
    getFormatter(),
    createClient(),
    getCurrentUser(),
  ]);

  let query = supabase
    .from("profiles")
    .select("id, display_name, org_name, email, phone, is_suspended, deactivated_at, created_at, user_roles(role)")
    .order("created_at", { ascending: false })
    .limit(100);
  if (q) query = query.or(`display_name.ilike.%${q}%,org_name.ilike.%${q}%,email.ilike.%${q}%`);
  if (onlySuspended) query = query.eq("is_suspended", true);
  const [{ data: users }, { data: removals }] = await Promise.all([
    query,
    supabase.from("data_removal_requests").select("id, user_id, email_snapshot, reason, created_at").eq("status", "open").order("created_at"),
  ]);

  return (
    <div className="space-y-6">
      <form className="flex flex-wrap gap-2" role="search">
        <label htmlFor="admin-user-q" className="sr-only">
          {t("search")}
        </label>
        <input id="admin-user-q" name="q" defaultValue={q} placeholder={t("search")} className="h-11 min-w-0 flex-1 rounded-full border border-wl-border bg-wl-surface px-4 text-base" />
        <button type="submit" className="h-11 rounded-full bg-wl-primary px-5 text-sm text-wl-on-primary">
          {t("apply")}
        </button>
      </form>

      <ul className="divide-y divide-wl-border overflow-hidden wl-card rounded-3xl border border-wl-border bg-wl-surface">
        {(users ?? []).map((u) => (
          <li key={u.id} className="flex flex-wrap items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <Link href={`/users/${u.id}`} className="font-medium hover:underline">
                {u.org_name ?? u.display_name}
              </Link>
              <p className="truncate text-xs text-wl-ink-soft">
                {u.display_name} · {u.email} · {(u.user_roles ?? []).map((r) => tRoles(r.role)).join(", ")}
              </p>
              <p className="text-xs text-wl-ink-muted">{t("joined", { date: format.dateTime(new Date(u.created_at), { dateStyle: "medium" }) })}</p>
            </div>
            {u.is_suspended ? <span className="rounded-full bg-wl-chrome-soft px-2.5 py-1 text-xs text-wl-danger">{t("suspendedBadge")}</span> : null}
            {u.deactivated_at ? <span className="rounded-full bg-wl-chrome-soft px-2.5 py-1 text-xs">{t("deactivatedBadge")}</span> : null}
            {u.id !== me?.id ? (
              u.is_suspended ? (
                <AdminAction label={t("unsuspend")} title={t("unsuspendTitle")} confirmLabel={t("unsuspend")} note="optional" action={setSuspendedAction.bind(null, u.id, false)} />
              ) : (
                <AdminAction label={t("suspend")} title={t("suspendTitle", { name: u.org_name ?? u.display_name })} body={t("suspendBody")} confirmLabel={t("suspend")} note="required" tone="danger" action={setSuspendedAction.bind(null, u.id, true)} />
              )
            ) : null}
          </li>
        ))}
      </ul>

      <section id="removals" aria-labelledby="removals-heading" className="space-y-3">
        <h2 id="removals-heading" className="text-lg font-medium">
          {t("removalsTitle")}
        </h2>
        {(removals ?? []).length === 0 ? (
          <p className="text-sm text-wl-ink-soft">{t("removalsEmpty")}</p>
        ) : (
          <ul className="space-y-2">
            {(removals ?? []).map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 wl-card rounded-3xl border border-wl-border bg-wl-surface p-3">
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-medium">{r.email_snapshot ?? r.user_id}</p>
                  {r.reason ? <p className="text-wl-ink-soft">{r.reason}</p> : null}
                  <p className="text-xs text-wl-ink-muted">{format.dateTime(new Date(r.created_at), { dateStyle: "medium" })}</p>
                </div>
                <AdminAction label={t("erase")} title={t("eraseTitle")} body={t("eraseBody")} confirmLabel={t("erase")} note="none" tone="danger" action={completeRemovalRequestAction.bind(null, r.id)} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
