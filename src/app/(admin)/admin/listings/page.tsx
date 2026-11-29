import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { AdminAction } from "@/components/admin/admin-action";
import { StreamChip } from "@/components/listings/stream-chip";
import { removeListingAction } from "@/lib/actions/admin";
import { LISTING_STATUS_STYLES } from "@/lib/design/status";
import { LISTING_STATUSES, type ListingStatus, type WasteType } from "@/lib/domain";
import { normalizeListingRef } from "@/lib/listing-ref";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("admin.tabs"))("listings") };
}

/** FR-11.1 all listings, searchable, with removal. */
export default async function AdminListingsPage({ searchParams }: PageProps<"/admin/listings">) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const status = typeof params.status === "string" && (LISTING_STATUSES as readonly string[]).includes(params.status) ? (params.status as ListingStatus) : undefined;
  const [t, tStatus, format, supabase] = await Promise.all([getTranslations("admin.listings"), getTranslations("listingStatus"), getFormatter(), createClient()]);

  let query = supabase
    .from("listings")
    .select("id, ref_code, title, waste_type, status, created_at, flagged_for_review, provider:profiles!listings_provider_id_fkey(id, display_name, org_name)")
    .order("created_at", { ascending: false })
    .limit(100);
  // A post ID ("WL-7K3P9X", typed loosely) finds that listing; anything else searches titles.
  const ref = normalizeListingRef(q);
  if (ref) query = query.eq("ref_code", ref);
  else if (q) query = query.ilike("title", `%${q.replace(/[%_]/g, "")}%`);
  if (status) query = query.eq("status", status);
  const { data } = await query;

  return (
    <div className="space-y-4">
      <form className="flex flex-wrap gap-2" role="search">
        <label htmlFor="admin-q" className="sr-only">
          {t("search")}
        </label>
        <input id="admin-q" name="q" defaultValue={q} placeholder={t("search")} className="h-11 min-w-0 flex-1 rounded-full border border-wl-border bg-wl-surface px-4 text-base" />
        <label htmlFor="admin-status" className="sr-only">
          {t("status")}
        </label>
        <select id="admin-status" name="status" defaultValue={status ?? ""} className="h-11 rounded-full border border-wl-border bg-wl-surface px-4">
          <option value="">{t("anyStatus")}</option>
          {LISTING_STATUSES.map((s) => (
            <option key={s} value={s}>
              {tStatus(s)}
            </option>
          ))}
        </select>
        <button type="submit" className="h-11 rounded-full bg-wl-primary px-5 text-sm text-wl-on-primary">
          {t("apply")}
        </button>
      </form>
      <ul className="divide-y divide-wl-border overflow-hidden wl-card rounded-3xl border border-wl-border bg-wl-surface">
        {(data ?? []).map((l) => {
          const provider = Array.isArray(l.provider) ? l.provider[0] : l.provider;
          return (
            <li key={l.id} className="flex flex-wrap items-center gap-3 p-3">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <StreamChip type={l.waste_type as WasteType} className="py-0.5 text-xs" />
                  <span className={cn("rounded-full border px-2 py-0.5 text-xs", LISTING_STATUS_STYLES[l.status as ListingStatus])}>{tStatus(l.status as ListingStatus)}</span>
                  <span className="rounded-md bg-wl-chrome-soft px-1.5 py-0.5 font-mono text-xs font-semibold tracking-wider">{l.ref_code}</span>
                </div>
                <Link href={`/listings/${l.id}`} className="block truncate font-medium hover:underline">
                  {l.title}
                </Link>
                <p className="text-xs text-wl-ink-soft">
                  {provider?.org_name ?? provider?.display_name} · {format.dateTime(new Date(l.created_at), { dateStyle: "medium" })}
                </p>
              </div>
              {l.status !== "removed" ? (
                <AdminAction
                  label={t("remove")}
                  title={t("removeTitle", { title: l.title })}
                  body={l.status === "reserved" ? t("removeReservedBody") : t("removeBody")}
                  confirmLabel={t("remove")}
                  note="required"
                  tone="danger"
                  action={removeListingAction.bind(null, l.id)}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
