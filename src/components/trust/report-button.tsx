import Link from "next/link";
import { Flag } from "lucide-react";
import { getTranslations } from "next-intl/server";

/**
 * FR-8.3 entry point to the report centre. Opens the report form with the
 * post (by its ID) or the member already filled in, so the reporter only has
 * to say what happened and attach screenshots.
 */
export async function ReportButton({ targetType, targetId, refCode }: { targetType: "listing" | "user"; targetId: string; refCode?: string | null }) {
  const t = await getTranslations("report");
  const href = targetType === "listing" ? `/reports/new?listing=${encodeURIComponent(refCode ?? targetId)}` : `/reports/new?user=${targetId}`;
  return (
    <Link
      href={href}
      className="inline-flex h-10 items-center gap-2 rounded-full px-3 text-sm text-wl-ink-soft transition-colors hover:bg-wl-chrome-soft hover:text-wl-ink"
    >
      <Flag aria-hidden className="size-4" />
      {targetType === "listing" ? t("reportListing") : t("reportUser")}
    </Link>
  );
}
