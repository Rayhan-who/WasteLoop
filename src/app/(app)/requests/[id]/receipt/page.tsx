import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { PrintButton } from "@/components/exchange/print-button";
import { Quantity } from "@/components/listings/listing-bits";
import { LogoMark } from "@/components/layout/logo";
import type { QuantityUnit, WasteType } from "@/lib/domain";
import { createClient } from "@/lib/supabase/server";

type Params = { id: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("receipt"))("title") };
}

/** FR-7.2 printable receipt: sequential number, both parties, item, quantity, amount, date. */
export default async function ReceiptPage({ params }: { params: Promise<Params> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const [t, tStreams, format, supabase] = await Promise.all([
    getTranslations("receipt"),
    getTranslations("streams"),
    getFormatter(),
    createClient(),
  ]);
  const { data } = await supabase.rpc("receipt_for_request", { p_request: id });
  const r = data?.[0];
  if (!r || !r.receipt_number) notFound();

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 py-6 print:max-w-none print:p-0">
      <div className="flex items-center justify-between print:hidden">
        <Link href={`/requests/${id}`} className="inline-flex min-h-11 items-center gap-2 text-sm text-wl-ink-soft hover:text-wl-ink">
          <ArrowLeft aria-hidden className="size-4" />
          {t("back")}
        </Link>
        <PrintButton label={t("print")} />
      </div>

      <article className="space-y-6 wl-card rounded-3xl border border-wl-border bg-wl-surface p-6 sm:p-10 print:border-0">
        <header className="flex items-start justify-between gap-4 border-b border-wl-border pb-5">
          <div className="flex items-center gap-2">
            <LogoMark className="size-9" />
            <div>
              <p className="text-lg font-medium" lang="en">
                WasteLoop
              </p>
              <p className="text-xs text-wl-ink-soft">{t("subtitle")}</p>
            </div>
          </div>
          <div className="text-right">
            <h1 className="text-xl font-medium text-wl-money">{t("title")}</h1>
            <p className="font-mono text-sm">{r.receipt_number}</p>
            {r.status === "refunded" ? <p className="text-sm font-medium text-wl-danger">{t("refunded")}</p> : null}
          </div>
        </header>

        <dl className="grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-xs tracking-wide text-wl-ink-muted uppercase">{t("paidBy")}</dt>
            <dd className="font-medium">{r.payer_name}</dd>
            {r.payer_location ? <dd className="text-sm text-wl-ink-soft">{r.payer_location}</dd> : null}
          </div>
          <div>
            <dt className="text-xs tracking-wide text-wl-ink-muted uppercase">{t("paidTo")}</dt>
            <dd className="font-medium">{r.payee_name}</dd>
            {r.payee_location ? <dd className="text-sm text-wl-ink-soft">{r.payee_location}</dd> : null}
          </div>
          <div>
            <dt className="text-xs tracking-wide text-wl-ink-muted uppercase">{t("date")}</dt>
            <dd>{r.paid_at ? format.dateTime(new Date(r.paid_at), { dateStyle: "long", timeStyle: "short" }) : "—"}</dd>
          </div>
          <div>
            <dt className="text-xs tracking-wide text-wl-ink-muted uppercase">{t("method")}</dt>
            <dd>
              {r.provider === "mock" ? t("mockMethod") : r.provider} {r.provider_ref ? <span className="font-mono text-xs text-wl-ink-soft">({r.provider_ref})</span> : null}
            </dd>
          </div>
        </dl>

        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-wl-border text-left text-xs tracking-wide text-wl-ink-muted uppercase">
              <th className="py-2 font-medium">{t("item")}</th>
              <th className="py-2 font-medium">{t("quantity")}</th>
              <th className="py-2 text-right font-medium">{t("amount")}</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-wl-border">
              <td className="py-3">
                <p className="font-medium">{r.listing_title}</p>
                <p className="text-xs text-wl-ink-soft">{tStreams(r.waste_type as WasteType)}</p>
              </td>
              <td className="py-3">
                <Quantity value={Number(r.quantity_value)} unit={r.quantity_unit as QuantityUnit} />
              </td>
              <td className="py-3 text-right">{format.number(Number(r.amount), { style: "currency", currency: r.currency ?? "BDT" })}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2} className="pt-3 text-right font-medium">
                {t("total")}
              </td>
              <td className="pt-3 text-right text-lg font-medium text-wl-money">{format.number(Number(r.amount), { style: "currency", currency: r.currency ?? "BDT" })}</td>
            </tr>
          </tfoot>
        </table>

        <p className="border-t border-wl-border pt-4 text-xs leading-relaxed text-wl-ink-soft">{t("disclaimer")}</p>
      </article>
    </div>
  );
}
