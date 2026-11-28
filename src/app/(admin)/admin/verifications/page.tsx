import type { Metadata } from "next";
import Link from "next/link";
import { FileText } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { AdminAction } from "@/components/admin/admin-action";
import { reviewVerificationAction } from "@/lib/actions/admin";
import type { VerificationStatus } from "@/lib/domain";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("admin.tabs"))("verifications") };
}

/** FR-2.2 / FR-11.1 verification queue: approve, reject or request more information. */
export default async function VerificationsPage({ searchParams }: PageProps<"/admin/verifications">) {
  const params = await searchParams;
  const showAll = params.filter === "all";
  const [t, tStatus, format, supabase] = await Promise.all([
    getTranslations("admin.verifications"),
    getTranslations("verificationStatus"),
    getFormatter(),
    createClient(),
  ]);
  let query = supabase
    .from("organisations")
    .select("id, legal_name, registration_number, document_path, verification_status, submitted_at, reviewer_note, owner:profiles!organisations_owner_id_fkey(id, display_name, email)")
    .order("submitted_at", { ascending: true, nullsFirst: false })
    .limit(100);
  if (!showAll) query = query.in("verification_status", ["pending", "more_info"]);
  const { data } = await query;
  const orgs = data ?? [];

  // Short-lived signed links to the private documents (admin read policy on storage).
  const docs = await Promise.all(
    orgs.map(async (o) =>
      o.document_path ? (await supabase.storage.from("verification-docs").createSignedUrl(o.document_path, 600)).data?.signedUrl ?? null : null,
    ),
  );

  return (
    <div className="space-y-4">
      <div className="flex gap-2 text-sm">
        <Link href="/admin/verifications" className={cn("underline-offset-4", !showAll ? "font-medium underline" : "hover:underline")}>
          {t("waiting")}
        </Link>
        <span aria-hidden>·</span>
        <Link href="/admin/verifications?filter=all" className={cn("underline-offset-4", showAll ? "font-medium underline" : "hover:underline")}>
          {t("all")}
        </Link>
      </div>
      {orgs.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-wl-grey-200 bg-wl-surface p-8 text-center text-wl-ink-soft">{t("empty")}</p>
      ) : (
        <ul className="space-y-3">
          {orgs.map((o, i) => {
            const owner = Array.isArray(o.owner) ? o.owner[0] : o.owner;
            return (
              <li key={o.id} className="space-y-3 wl-card rounded-3xl border border-wl-border bg-wl-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">{o.legal_name}</p>
                    <p className="text-sm text-wl-ink-soft">
                      {owner ? (
                        <Link href={`/users/${owner.id}`} className="hover:underline">
                          {owner.display_name}
                        </Link>
                      ) : null}
                      {owner?.email ? ` · ${owner.email}` : ""}
                    </p>
                    <p className="text-sm text-wl-ink-soft">
                      {t("registration")}: {o.registration_number || "—"}
                      {o.submitted_at ? ` · ${t("submitted", { date: format.dateTime(new Date(o.submitted_at), { dateStyle: "medium" }) })}` : ""}
                    </p>
                  </div>
                  <span className="rounded-full bg-wl-chrome-soft px-2.5 py-1 text-xs">{tStatus(o.verification_status as VerificationStatus)}</span>
                </div>
                {o.reviewer_note ? <p className="rounded-xl bg-wl-chrome-soft p-2 text-sm">{o.reviewer_note}</p> : null}
                <div className="flex flex-wrap items-center gap-2">
                  {docs[i] ? (
                    <a href={docs[i] as string} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1 rounded-full border border-wl-border px-3 text-sm hover:border-wl-ink">
                      <FileText aria-hidden className="size-4" />
                      {t("viewDocument")}
                    </a>
                  ) : (
                    <span className="text-sm text-wl-ink-muted">{t("noDocument")}</span>
                  )}
                  <AdminAction label={t("approve")} title={t("approveTitle", { name: o.legal_name })} confirmLabel={t("approve")} tone="primary" note="optional" action={reviewVerificationAction.bind(null, o.id, "approved")} />
                  <AdminAction label={t("moreInfo")} title={t("moreInfoTitle")} body={t("noteRequired")} confirmLabel={t("moreInfo")} note="required" action={reviewVerificationAction.bind(null, o.id, "more_info")} />
                  <AdminAction label={t("reject")} title={t("rejectTitle")} body={t("noteRequired")} confirmLabel={t("reject")} note="required" tone="danger" action={reviewVerificationAction.bind(null, o.id, "rejected")} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
