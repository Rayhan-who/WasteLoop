import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Flag, ShieldCheck } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { AdminAction } from "@/components/admin/admin-action";
import { completeRemovalRequestAction, deleteUserAction, setSuspendedAction } from "@/lib/actions/admin";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("admin.tabs"))("users") };
}

/**
 * FR-11.2 every member: search, open reports against each account, suspend /
 * reinstate, delete; and open data-removal requests. Each row opens the
 * member's full admin page.
 */
export default async function AdminUsersPage({ searchParams }: PageProps<"/admin/users">) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 80).replace(/[%_,()]/g, "") : "";
  const filter = typeof params.filter === "string" ? params.filter : "all";
  const [t, tRoles, format, supabase, me] = await Promise.all([
    getTranslations("admin.users"),
    getTranslations("roles"),
    getFormatter(),
    createClient(),
    getCurrentUser(),
  ]);

  let query = supabase
    .from("profiles")
    .select("id, display_name, org_name, email, is_suspended, deactivated_at, created_at, user_roles(role)")
    .order("created_at", { ascending: false })
    .limit(200);
  if (q) query = query.or(`display_name.ilike.%${q}%,org_name.ilike.%${q}%,email.ilike.%${q}%`);
  if (filter === "suspended") query = query.eq("is_suspended", true);
  const [{ data: users }, { data: removals }, { data: openReports }] = await Promise.all([
    query,
    supabase.from("data_removal_requests").select("id, user_id, email_snapshot, reason, created_at").eq("status", "open").order("created_at"),
    supabase.from("reports").select("target_type, target_id").eq("status", "open").limit(1000),
  ]);

  // Open reports per account: against the member, or against one of their listings.
  const listingIds = (openReports ?? []).filter((r) => r.target_type === "listing").map((r) => r.target_id);
  const { data: reportedListings } = listingIds.length
    ? await supabase.from("listings").select("id, provider_id").in("id", listingIds)
    : { data: [] as { id: string; provider_id: string }[] };
  const ownerOf = new Map((reportedListings ?? []).map((l) => [l.id, l.provider_id]));
  const reportCount = new Map<string, number>();
  for (const r of openReports ?? []) {
    const owner = r.target_type === "user" ? r.target_id : ownerOf.get(r.target_id);
    if (owner) reportCount.set(owner, (reportCount.get(owner) ?? 0) + 1);
  }
  let rows = users ?? [];
  if (filter === "reported") rows = rows.filter((u) => reportCount.has(u.id)).sort((a, b) => (reportCount.get(b.id) ?? 0) - (reportCount.get(a.id) ?? 0));

  const chips: { key: string; label: string }[] = [
    { key: "all", label: t("filters.all") },
    { key: "reported", label: t("filters.reported") },
    { key: "suspended", label: t("filters.suspended") },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <form className="flex min-w-0 flex-1 flex-wrap gap-2" role="search">
          {filter !== "all" ? <input type="hidden" name="filter" value={filter} /> : null}
          <label htmlFor="admin-user-q" className="sr-only">
            {t("search")}
          </label>
          <input id="admin-user-q" name="q" defaultValue={q} placeholder={t("search")} className="h-11 min-w-0 flex-1 rounded-full border border-wl-border bg-wl-surface px-4 text-base" />
          <button type="submit" className="h-11 rounded-full bg-wl-primary px-5 text-sm text-wl-on-primary">
            {t("apply")}
          </button>
        </form>
        <nav aria-label={t("filters.label")} className="flex gap-1.5">
          {chips.map((c) => (
            <Link
              key={c.key}
              href={c.key === "all" ? "/admin/users" : `/admin/users?filter=${c.key}`}
              aria-current={filter === c.key ? "page" : undefined}
              className={cn(
                "inline-flex h-11 items-center rounded-full border px-4 text-sm",
                filter === c.key ? "border-wl-lime bg-wl-lime font-semibold text-wl-on-lime" : "border-wl-border bg-wl-surface hover:border-wl-grey-300",
              )}
            >
              {c.label}
            </Link>
          ))}
        </nav>
      </div>

      <p className="text-sm text-wl-ink-soft">{t("count", { count: rows.length })}</p>

      <ul className="wl-card divide-y divide-wl-border overflow-hidden rounded-3xl border border-wl-border bg-wl-surface">
        {rows.map((u) => {
          const roles = (u.user_roles ?? []).map((r) => r.role);
          const isAdmin = roles.includes("admin");
          const reports = reportCount.get(u.id) ?? 0;
          return (
            <li key={u.id} className="flex flex-wrap items-center gap-3 p-3">
              <Link href={`/admin/users/${u.id}`} className="group flex min-w-0 flex-1 items-center gap-3">
                <span aria-hidden className={cn("flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-bold", isAdmin ? "bg-wl-inverse text-wl-lime" : "bg-wl-lime-soft text-wl-lime-text")}>
                  {isAdmin ? <ShieldCheck className="size-4" /> : (u.org_name ?? u.display_name).slice(0, 2).toUpperCase()}
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-2 font-semibold group-hover:underline">
                    <span className="truncate">{u.org_name ?? u.display_name}</span>
                    {reports > 0 ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-wl-pending-tint px-2 py-0.5 text-[11px] font-semibold text-wl-pending-text">
                        <Flag aria-hidden className="size-3" />
                        {t("reports", { count: reports })}
                      </span>
                    ) : null}
                  </span>
                  <span className="block truncate text-xs text-wl-ink-soft">
                    {u.display_name} · {u.email} · {roles.map((r) => tRoles(r)).join(", ") || t("noRoles")}
                  </span>
                  <span className="block text-xs text-wl-ink-muted">{t("joined", { date: format.dateTime(new Date(u.created_at), { dateStyle: "medium" }) })}</span>
                </span>
              </Link>
              {u.is_suspended ? <span className="rounded-full bg-wl-chrome-soft px-2.5 py-1 text-xs text-wl-danger">{t("suspendedBadge")}</span> : null}
              {u.deactivated_at ? <span className="rounded-full bg-wl-chrome-soft px-2.5 py-1 text-xs">{t("deactivatedBadge")}</span> : null}
              {u.id !== me?.id && !isAdmin ? (
                <div className="flex flex-wrap gap-2">
                  {u.is_suspended ? (
                    <AdminAction label={t("unsuspend")} title={t("unsuspendTitle")} confirmLabel={t("unsuspend")} note="optional" action={setSuspendedAction.bind(null, u.id, false)} />
                  ) : (
                    <AdminAction
                      label={t("suspend")}
                      title={t("suspendTitle", { name: u.org_name ?? u.display_name })}
                      body={t("suspendBody")}
                      confirmLabel={t("suspend")}
                      note="required"
                      tone="danger"
                      action={setSuspendedAction.bind(null, u.id, true)}
                    />
                  )}
                  <AdminAction
                    label={t("delete")}
                    title={t("deleteTitle", { name: u.org_name ?? u.display_name })}
                    body={t("deleteBody")}
                    confirmLabel={t("delete")}
                    note="required"
                    tone="danger"
                    confirmWord="DELETE"
                    action={deleteUserAction.bind(null, u.id)}
                  />
                </div>
              ) : null}
              <ChevronRight aria-hidden className="hidden size-4 text-wl-ink-muted sm:block" />
            </li>
          );
        })}
      </ul>

      <section id="removals" aria-labelledby="removals-heading" className="space-y-3">
        <h2 id="removals-heading" className="text-lg font-bold">
          {t("removalsTitle")}
        </h2>
        {(removals ?? []).length === 0 ? (
          <p className="text-sm text-wl-ink-soft">{t("removalsEmpty")}</p>
        ) : (
          <ul className="space-y-2">
            {(removals ?? []).map((r) => (
              <li key={r.id} className="wl-card flex flex-wrap items-center gap-3 rounded-3xl border border-wl-border bg-wl-surface p-3">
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
