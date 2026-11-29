import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Lock, MapPin, Phone, Sparkles } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { requestTime } from "@/lib/clock";
import { PageBanner } from "@/components/app-shell/page-banner";
import { Chat, type ChatMessage } from "@/components/exchange/chat";
import { ExchangeActions } from "@/components/exchange/exchange-actions";
import { PaymentPanel } from "@/components/exchange/payment-panel";
import { PickupPanel } from "@/components/exchange/pickup-panel";
import { ReviewForm } from "@/components/exchange/review-form";
import { StatusSteps } from "@/components/exchange/status-steps";
import { Notice } from "@/components/forms/form-alert";
import { OfferBadge, ProviderName, Quantity } from "@/components/listings/listing-bits";
import { ListingRef } from "@/components/listings/listing-ref";
import { StreamChip } from "@/components/listings/stream-chip";
import { ReportButton } from "@/components/trust/report-button";
import { REQUEST_STATUS_STYLES } from "@/lib/design/status";
import { toLocalInputValue } from "@/lib/datetime";
import type { ListingOfferType, QuantityUnit, WasteType } from "@/lib/domain";
import { loadExchange } from "@/lib/exchange/load";
import { isCompleted, pickupActions, requestActions } from "@/lib/exchange/transitions";
import { completionLikelihood } from "@/lib/ml";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

type Params = { id: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("exchange"))("title") };
}

/**
 * The exchange workspace (Build Prompt §4): request status, actions, chat,
 * pickup scheduling, the exact address once accepted, payment if for sale,
 * mutual handover confirmation, and the review once complete.
 * Only the two parties can open it (my_requests returns nothing otherwise).
 */
export default async function ExchangePage({ params, searchParams }: { params: Promise<Params>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const ex = await loadExchange(id);
  if (!ex) notFound();
  const { row, state, userId } = ex;
  const sp = await searchParams;

  const [t, tStatus, format, supabase] = await Promise.all([
    getTranslations("exchange"),
    getTranslations("requestStatus"),
    getFormatter(),
    createClient(),
  ]);

  const completed = isCompleted(state);
  const accepted = row.request_status === "accepted";
  const statusKey = completed ? "completed" : (row.request_status as "pending" | "accepted" | "declined" | "cancelled" | "withdrawn");

  const [messages, detail, myReview, likelihood, refRow] = await Promise.all([
    accepted
      ? supabase.from("messages").select("id, sender_id, body, created_at").eq("request_id", id).order("created_at").limit(500)
      : Promise.resolve({ data: [] as ChatMessage[] }),
    // The exact address comes only from get_listing_detail(), which returns it once the request is accepted (SRS §4.4).
    accepted ? supabase.rpc("get_listing_detail", { p_listing_id: row.listing_id as string }) : Promise.resolve({ data: null }),
    completed ? supabase.from("reviews").select("id").eq("request_id", id).eq("reviewer_id", userId).maybeSingle() : Promise.resolve({ data: null }),
    // FR-6.5 (deferred ML): completion likelihood. Null today, so nothing is shown.
    accepted && !completed ? completionLikelihood(id) : Promise.resolve(null),
    supabase.rpc("lookup_listing_ref", { p_listing_id: row.listing_id as string }),
  ]);
  const refCode = refRow.data?.[0]?.ref_code ?? null;
  const exact = detail.data?.[0] ?? null;

  const now = requestTime();
  const from = new Date(row.available_from as string).getTime();
  const minLocal = toLocalInputValue(new Date(Math.max(now + 15 * 60_000, from)));
  const maxLocal = toLocalInputValue(new Date(row.available_until as string));

  const reached: 0 | 1 | 2 | 3 | 4 = completed ? 4 : state.pickup?.status === "confirmed" ? 3 : accepted ? 2 : 1;
  const stopped = ["declined", "cancelled", "withdrawn"].includes(row.request_status as string)
    ? (row.request_status as "declined" | "cancelled" | "withdrawn")
    : undefined;
  const counterpart = row.counterpart_name ?? "";

  return (
    <>
      <PageBanner eyebrow={t(state.side === "provider" ? "eyebrowProvider" : "eyebrowTaker")} title={row.listing_title ?? ""} subtitle={t("with", { name: counterpart })} />
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 md:px-8">
        <Link href="/requests" className="inline-flex min-h-11 items-center gap-2 text-sm text-wl-ink-soft hover:text-wl-ink">
          <ArrowLeft aria-hidden className="size-4" />
          {t("back")}
        </Link>

        {sp.payment === "paid" ? <Notice tone="success">{t("payment.success")}</Notice> : null}
        {sp.payment === "failed" ? <Notice>{t("payment.failedNotice")}</Notice> : null}

        <div className="grid gap-5 lg:grid-cols-[3fr_2fr]">
          <div className="space-y-5">
            <section className="space-y-4 wl-card rounded-3xl border border-wl-border bg-wl-surface p-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className={cn("inline-flex rounded-full border px-2.5 py-1 text-sm", REQUEST_STATUS_STYLES[statusKey])}>{tStatus(statusKey)}</span>
                <span className="text-sm text-wl-ink-soft">
                  {t("requestedOn", { date: format.dateTime(new Date(row.created_at as string), { dateStyle: "medium", timeStyle: "short" }) })}
                </span>
              </div>
              <StatusSteps reached={reached} stopped={stopped} />
              {row.message ? (
                <blockquote className="rounded-xl bg-wl-chrome-soft p-3 text-sm">
                  <span className="block text-xs text-wl-ink-muted">{state.side === "provider" ? t("theirMessage", { name: counterpart }) : t("yourMessage")}</span>
                  {row.message}
                </blockquote>
              ) : null}
              {row.request_status === "pending" ? (
                <p className="text-sm text-wl-ink-soft">{state.side === "provider" ? t("pendingProvider") : t("pendingTaker")}</p>
              ) : null}
              {likelihood ? (
                <p className="flex items-start gap-2 text-sm text-wl-ink-soft">
                  <Sparkles aria-hidden className="mt-0.5 size-4" />
                  {likelihood.explanation}
                </p>
              ) : null}
              <ExchangeActions requestId={id} actions={requestActions(state)} />
            </section>

            {row.offer_type === "for_sale" && (accepted || completed) ? (
              <PaymentPanel
                requestId={id}
                side={state.side}
                amount={Number(row.price_amount)}
                currency={row.currency ?? "BDT"}
                paid={Boolean(row.paid)}
                canPay={pickupActions(state).includes("pay")}
              />
            ) : null}

            {accepted ? (
              <PickupPanel
                requestId={id}
                side={state.side}
                actions={pickupActions(state)}
                pickup={
                  state.pickup && row.pickup_at
                    ? {
                        status: state.pickup.status,
                        at: row.pickup_at,
                        proposedByMe: state.pickup.proposedByMe,
                        providerConfirmed: Boolean(row.provider_confirmed),
                        takerConfirmed: Boolean(row.taker_confirmed),
                        completedAt: row.completed_at,
                      }
                    : null
                }
                minLocal={minLocal}
                maxLocal={maxLocal}
                edible={row.waste_type === "edible_food"}
                forSale={row.offer_type === "for_sale"}
                paid={Boolean(row.paid)}
              />
            ) : null}

            {completed ? (
              myReview.data ? (
                <Notice tone="success">{t("reviewed")}</Notice>
              ) : (
                <ReviewForm requestId={id} otherName={counterpart} />
              )
            ) : null}
          </div>

          <div className="space-y-5">
            <section className="space-y-3 wl-card rounded-3xl border border-wl-border bg-wl-surface p-5">
              <div className="flex flex-wrap items-center gap-2">
                <StreamChip type={row.waste_type as WasteType} />
                <OfferBadge offer={row.offer_type as ListingOfferType} price={row.price_amount === null ? null : Number(row.price_amount)} currency={row.currency ?? "BDT"} />
              </div>
              <p className="text-sm">
                <Quantity value={Number(row.quantity_value)} unit={row.quantity_unit as QuantityUnit} /> ·{" "}
                <Link href={`/listings/${row.listing_id}`} className="underline-offset-4 hover:underline">
                  {t("viewListing")}
                </Link>
              </p>
              <Link href={`/users/${row.counterpart_id}`} className="block text-sm hover:underline">
                <span className="text-wl-ink-muted">{state.side === "provider" ? t("taker") : t("provider")}: </span>
                <ProviderName name={counterpart} verified={Boolean(row.counterpart_verified)} className="font-medium" />
              </Link>
              <div className="flex flex-wrap items-center gap-2 border-t border-wl-border pt-3">
                {refCode ? <ListingRef code={refCode} size="sm" /> : null}
                {state.side === "provider" ? (
                  <ReportButton targetType="user" targetId={row.counterpart_id as string} />
                ) : (
                  <ReportButton targetType="listing" targetId={row.listing_id as string} refCode={refCode} />
                )}
              </div>

              {accepted && exact?.pickup_address_exact ? (
                <div className="space-y-1 rounded-xl bg-wl-success-tint p-3 text-sm">
                  <p className="flex items-center gap-1.5 font-medium text-wl-success">
                    <MapPin aria-hidden className="size-4" />
                    {t("exactAddress")}
                  </p>
                  <p>{exact.pickup_address_exact}</p>
                  {exact.exact_lat && exact.exact_lng ? (
                    <a
                      href={`https://www.openstreetmap.org/?mlat=${exact.exact_lat}&mlon=${exact.exact_lng}#map=18/${exact.exact_lat}/${exact.exact_lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block pt-1 text-xs underline"
                    >
                      {t("openMap")}
                    </a>
                  ) : null}
                </div>
              ) : (
                <p className="flex items-center gap-2 rounded-xl bg-wl-chrome-soft p-3 text-sm text-wl-ink-soft">
                  <Lock aria-hidden className="size-4 shrink-0" />
                  {row.pickup_area_label} · {t("addressAfterAccept")}
                </p>
              )}

              {accepted && row.counterpart_phone ? (
                <a href={`tel:${row.counterpart_phone}`} className="flex items-center gap-2 text-sm underline-offset-4 hover:underline">
                  <Phone aria-hidden className="size-4" />
                  {row.counterpart_phone}
                </a>
              ) : null}
            </section>

            {accepted ? (
              <Chat requestId={id} userId={userId} otherName={counterpart} initial={(messages.data ?? []) as ChatMessage[]} canSend={!completed} />
            ) : (
              <p className="rounded-2xl border border-dashed border-wl-grey-200 bg-wl-surface p-5 text-center text-sm text-wl-ink-soft">{t("chatAfterAccept")}</p>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
