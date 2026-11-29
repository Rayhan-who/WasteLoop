import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Camera, EyeOff, Hash, MessageSquareText } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageBanner } from "@/components/app-shell/page-banner";
import { ReportForm } from "@/components/trust/report-form";
import type { ListingLookup } from "@/lib/actions/trust";
import { normalizeListingRef } from "@/lib/listing-ref";
import { listingPhotoUrl } from "@/lib/listings/queries";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("reports"))("newTitle") };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * FR-8.3 file a report. ?listing= takes a post ID (WL-XXXXXX) or the
 * listing's uuid; ?user= reports a member. Both come pre-filled from the
 * "Report" links on listings, profiles and exchanges.
 */
export default async function NewReportPage({ searchParams }: PageProps<"/reports/new">) {
  const sp = await searchParams;
  const listingParam = typeof sp.listing === "string" ? sp.listing.slice(0, 64) : "";
  const userParam = typeof sp.user === "string" && UUID.test(sp.user) ? sp.user : null;
  const [t, user, supabase] = await Promise.all([getTranslations("reports"), getCurrentUser(), createClient()]);

  let initialListing: ListingLookup | null = null;
  let targetUser: { id: string; name: string } | null = null;
  if (userParam && userParam !== user?.id) {
    const { data } = await supabase.from("profiles_public").select("id, display_name, org_name").eq("id", userParam).maybeSingle();
    if (data?.id) targetUser = { id: data.id, name: data.org_name ?? data.display_name ?? "" };
  } else if (listingParam) {
    const code = UUID.test(listingParam) ? null : normalizeListingRef(listingParam);
    const { data } = UUID.test(listingParam)
      ? await supabase.rpc("lookup_listing_ref", { p_listing_id: listingParam })
      : code
        ? await supabase.rpc("lookup_listing_ref", { p_ref: code })
        : { data: null };
    const row = data?.[0];
    if (row) {
      initialListing = {
        id: row.id,
        refCode: row.ref_code,
        title: row.title,
        wasteType: row.waste_type,
        status: row.status,
        providerName: row.provider_name,
        isOwn: row.provider_id === user?.id,
        coverUrl: await listingPhotoUrl(row.cover_photo_path),
      };
    }
  }

  const tips = [
    { icon: Hash, key: "id" },
    { icon: Camera, key: "shots" },
    { icon: MessageSquareText, key: "detail" },
    { icon: EyeOff, key: "private" },
  ] as const;

  return (
    <>
      <PageBanner eyebrow={t("eyebrow")} title={t("newTitle")} subtitle={t("newSubtitle")} />
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 md:px-8">
        <Link href="/reports" className="inline-flex min-h-11 items-center gap-2 text-sm text-wl-ink-soft hover:text-wl-ink">
          <ArrowLeft aria-hidden className="size-4" />
          {t("back")}
        </Link>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <ReportForm
            userId={user?.id ?? ""}
            initialRef={initialListing ? initialListing.refCode : normalizeListingRef(listingParam) ?? ""}
            initialListing={initialListing}
            targetUser={targetUser}
          />
          <aside aria-labelledby="tips-h" className="space-y-3 lg:sticky lg:top-24 lg:self-start">
            <div className="wl-card space-y-4 rounded-3xl border border-wl-border bg-wl-surface p-5">
              <h2 id="tips-h" className="font-display text-lg font-bold">
                {t("tips.title")}
              </h2>
              <ul className="space-y-3">
                {tips.map((tip) => (
                  <li key={tip.key} className="flex gap-3 text-sm">
                    <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-wl-lime-soft text-wl-lime-text">
                      <tip.icon className="size-4" />
                    </span>
                    <span>
                      <span className="block font-semibold">{t(`tips.${tip.key}.title`)}</span>
                      <span className="block text-wl-ink-soft">{t(`tips.${tip.key}.body`)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>
      </div>
    </>
  );
}
