import Image from "next/image";
import Link from "next/link";
import { Clock, MapPin } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { WASTE_STREAM_STYLES } from "@/lib/design/streams";
import type { ListingOfferType, QuantityUnit, WasteType } from "@/lib/domain";
import type { ListingCardData } from "@/lib/listings/queries";
import { cn } from "@/lib/utils";
import { OfferBadge, ProviderName, Quantity } from "./listing-bits";
import { StreamChip } from "./stream-chip";

/** Photo, or a neutral placeholder showing the stream icon when there is none. */
export function ListingImage({
  type,
  photoUrl,
  alt,
  className,
  sizes,
}: {
  type: WasteType;
  photoUrl: string | null;
  alt: string;
  className?: string;
  sizes: string;
}) {
  const style = WASTE_STREAM_STYLES[type];
  const Icon = style.icon;
  return (
    <div className={cn("relative overflow-hidden bg-wl-chrome-soft", className)}>
      {photoUrl ? (
        <Image src={photoUrl} alt={alt} fill sizes={sizes} className="object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105" />
      ) : (
        <div className={cn("relative flex h-full w-full items-center justify-center", style.tint)}>
          {/* soft light and texture so photo-less listings still feel crafted */}
          <span aria-hidden className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgb(255_255_255/0.55),transparent_60%)] dark:bg-[radial-gradient(circle_at_30%_20%,rgb(255_255_255/0.08),transparent_60%)]" />
          <span aria-hidden className="wl-dots absolute inset-0 opacity-60" />
          <span className="relative flex size-20 items-center justify-center rounded-full bg-wl-surface/85 shadow-[var(--shadow-lift)] transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-110 group-hover:rotate-6">
            <Icon aria-hidden strokeWidth={1.5} className={cn("size-9", style.iconColor)} />
          </span>
        </div>
      )}
    </div>
  );
}

/** Marketplace card. The whole card is one link; status reserved is flagged. */
export function ListingCard({ listing, photoUrl, now }: { listing: ListingCardData; photoUrl: string | null; now: Date }) {
  const t = useTranslations("listing");
  const tStatus = useTranslations("listingStatus");
  const format = useFormatter();
  const type = listing.waste_type as WasteType;
  const until = listing.available_until ? new Date(listing.available_until) : null;
  const name = listing.provider_org_name ?? listing.provider_display_name ?? "";

  return (
    <Link
      href={`/listings/${listing.id}`}
      className="wl-lift group flex h-full flex-col overflow-hidden rounded-3xl border border-wl-border bg-wl-surface hover:border-wl-lime-mark/50"
    >
      <div className="relative">
        <ListingImage type={type} photoUrl={photoUrl} alt={listing.title ?? ""} className="m-2 aspect-[4/3] rounded-[1.25rem]" sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw" />
        <StreamChip type={type} className="absolute top-5 left-5 shadow-sm" />
        {listing.status === "reserved" ? (
          <span className="absolute top-5 right-5 rounded-full bg-wl-pending-tint px-2.5 py-1 text-xs font-medium text-wl-pending-text">
            {tStatus("reserved")}
          </span>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-2 px-4 pt-2 pb-4">
        <h3 className="line-clamp-2 font-display text-[1.05rem] font-semibold text-wl-ink">{listing.title}</h3>
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm text-wl-ink-soft">
            <Quantity value={Number(listing.quantity_value)} unit={listing.quantity_unit as QuantityUnit} />
          </span>
          <OfferBadge
            offer={listing.offer_type as ListingOfferType}
            price={listing.price_amount === null ? null : Number(listing.price_amount)}
            currency={listing.currency ?? "BDT"}
          />
        </div>
        <div className="mt-auto space-y-1 pt-2 text-sm text-wl-ink-soft">
          <p className="flex items-center gap-1.5">
            <MapPin aria-hidden className="size-4 shrink-0" />
            <span className="truncate">{listing.pickup_area_label}</span>
            {typeof listing.distance_km === "number" ? (
              <span className="ml-auto shrink-0 font-medium text-wl-ink">
                {t("distance", { km: format.number(listing.distance_km, { maximumFractionDigits: 1 }) })}
              </span>
            ) : null}
          </p>
          {until ? (
            <p className="flex items-center gap-1.5">
              <Clock aria-hidden className="size-4 shrink-0" />
              {t("endsIn", { time: format.relativeTime(until, now) })}
            </p>
          ) : null}
          <ProviderName name={name} verified={listing.provider_verified ?? false} className="text-wl-ink" />
        </div>
      </div>
    </Link>
  );
}
