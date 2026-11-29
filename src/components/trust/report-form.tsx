"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Camera, CheckCircle2, Hash, ImagePlus, Loader2, Search, UserRound, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { lookupListingAction, reportAction, type ListingLookup } from "@/lib/actions/trust";
import type { WasteType } from "@/lib/domain";
import { WASTE_STREAM_STYLES } from "@/lib/design/streams";
import { ACCEPTED_PHOTO_TYPES, MAX_SOURCE_BYTES, preparePhoto } from "@/lib/photos/resize";
import { MAX_REPORT_DETAIL, MAX_REPORT_SCREENSHOTS, MIN_REPORT_DETAIL, REPORT_EVIDENCE_BUCKET, REPORT_REASONS, type ReportReason } from "@/lib/report-reasons";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type Shot = { path: string; preview: string };

/**
 * FR-8.3 report centre form. A member names the post by its ID (WL-XXXXXX),
 * picks what went wrong, describes it and attaches up to three screenshots,
 * so a moderator can verify the problem without asking back. Screenshots go
 * straight to the private report-evidence bucket under the member's folder.
 */
export function ReportForm({
  userId,
  initialRef = "",
  initialListing = null,
  targetUser = null,
}: {
  userId: string;
  initialRef?: string;
  initialListing?: ListingLookup | null;
  /** Reporting a member instead of a post. */
  targetUser?: { id: string; name: string } | null;
}) {
  const t = useTranslations("report");
  const tErr = useTranslations("formErrors");
  const tStreams = useTranslations("streams");
  const router = useRouter();
  const supabase = createClient();

  const [ref, setRef] = useState(initialListing?.refCode ?? initialRef);
  const [listing, setListing] = useState<ListingLookup | null>(initialListing);
  const [lookupError, setLookupError] = useState<"invalid" | "notFound" | "own" | null>(initialListing?.isOwn ? "own" : null);
  const [looking, startLookup] = useTransition();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [detail, setDetail] = useState("");
  const [shots, setShots] = useState<Shot[]>([]);
  const [uploading, setUploading] = useState(0);
  const [shotProblem, setShotProblem] = useState<"type" | "size" | "failed" | "limit" | null>(null);
  const [touched, setTouched] = useState(false);
  const [sending, startSend] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const shotsRef = useRef<Shot[]>([]);
  useEffect(() => {
    shotsRef.current = shots;
  }, [shots]);

  // Free the in-memory previews when leaving the page.
  useEffect(() => () => shotsRef.current.forEach((s) => URL.revokeObjectURL(s.preview)), []);

  const find = () => {
    startLookup(async () => {
      const res = await lookupListingAction(ref);
      if (!res.ok) {
        setListing(null);
        setLookupError(res.error);
        return;
      }
      setListing(res.listing);
      setRef(res.listing.refCode);
      setLookupError(res.listing.isOwn ? "own" : null);
    });
  };

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setShotProblem(null);
    const room = MAX_REPORT_SCREENSHOTS - shots.length;
    if (files.length > room) setShotProblem("limit");
    for (const file of Array.from(files).slice(0, Math.max(0, room))) {
      if (!(ACCEPTED_PHOTO_TYPES as readonly string[]).includes(file.type)) {
        setShotProblem("type");
        continue;
      }
      if (file.size > MAX_SOURCE_BYTES) {
        setShotProblem("size");
        continue;
      }
      setUploading((n) => n + 1);
      try {
        // Screenshots keep more pixels than listing photos so small text stays readable.
        const photo = await preparePhoto(file, 2000, 0.88);
        const path = `${userId}/${crypto.randomUUID()}.${photo.ext}`;
        const { error } = await supabase.storage.from(REPORT_EVIDENCE_BUCKET).upload(path, photo.blob, { contentType: photo.contentType, upsert: false });
        if (error) {
          console.error("evidence upload", error.message);
          setShotProblem("failed");
        } else {
          setShots((s) => [...s, { path, preview: URL.createObjectURL(photo.blob) }]);
        }
      } finally {
        setUploading((n) => n - 1);
      }
    }
    if (fileRef.current) fileRef.current.value = "";
  }

  async function removeShot(shot: Shot) {
    setShots((s) => s.filter((x) => x.path !== shot.path));
    URL.revokeObjectURL(shot.preview);
    await supabase.storage.from(REPORT_EVIDENCE_BUCKET).remove([shot.path]);
  }

  const target = targetUser ? { type: "user" as const, id: targetUser.id } : listing && !listing.isOwn ? { type: "listing" as const, id: listing.id } : null;
  const detailShort = detail.trim().length < MIN_REPORT_DETAIL;
  const ready = !!target && !!reason && !detailShort && uploading === 0;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!ready || !target || !reason) return;
    startSend(async () => {
      const res = await reportAction({ targetType: target.type, targetId: target.id, reason, detail, evidencePaths: shots.map((s) => s.path) });
      if (!res.ok) {
        toast.error(tErr(res.error));
        return;
      }
      toast.success(t("thanks"));
      router.push("/reports?sent=1");
    });
  };

  const stream = listing ? WASTE_STREAM_STYLES[listing.wasteType as WasteType] : null;
  const StreamIcon = stream?.icon;
  const shotProblemText = shotProblem ? t(`shots.problem.${shotProblem}`, { max: MAX_REPORT_SCREENSHOTS }) : null;

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      {/* 1 · which post (or member) */}
      <section aria-labelledby="rf-target" className="wl-card space-y-3 rounded-3xl border border-wl-border bg-wl-surface p-5">
        <h2 id="rf-target" className="flex items-center gap-2 font-display text-lg font-bold">
          <Step n={1} />
          {targetUser ? t("form.whoTitle") : t("form.postTitle")}
        </h2>
        {targetUser ? (
          <p className="flex items-center gap-3 rounded-2xl bg-wl-chrome-soft p-3">
            <span aria-hidden className="flex size-10 items-center justify-center rounded-full bg-wl-lime-soft text-wl-lime-text">
              <UserRound className="size-5" />
            </span>
            <span className="font-semibold">{targetUser.name}</span>
          </p>
        ) : (
          <>
            <p className="text-sm text-wl-ink-soft">{t("form.postHint")}</p>
            <div className="flex gap-2">
              <label htmlFor="rf-ref" className="sr-only">
                {t("form.refLabel")}
              </label>
              <div className="relative min-w-0 flex-1">
                <Hash aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-wl-ink-muted" />
                <input
                  id="rf-ref"
                  value={ref}
                  onChange={(e) => {
                    setRef(e.target.value);
                    setLookupError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      find();
                    }
                  }}
                  placeholder="WL-7K3P9X"
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={lookupError ? true : undefined}
                  aria-describedby="rf-ref-msg"
                  className="h-12 w-full rounded-full border border-wl-border bg-wl-surface pr-4 pl-10 font-mono text-base tracking-wider uppercase outline-none focus-visible:border-wl-ink"
                />
              </div>
              <Button type="button" onClick={find} disabled={looking || !ref.trim()} className="h-12 rounded-full px-5">
                {looking ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Search aria-hidden className="size-4" />}
                {t("form.find")}
              </Button>
            </div>
            <p id="rf-ref-msg" aria-live="polite" className={cn("text-sm text-wl-danger", !lookupError && "sr-only")}>
              {lookupError ? t(`form.lookup.${lookupError}`) : ""}
            </p>
            {listing ? (
              <div className={cn("flex items-center gap-3 rounded-2xl border p-3 animate-fade-up", listing.isOwn ? "border-wl-border opacity-70" : "border-wl-lime/60 bg-wl-lime-soft/40")}>
                <span className={cn("relative flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl", stream?.tint)}>
                  {listing.coverUrl ? (
                    <Image src={listing.coverUrl} alt="" fill sizes="64px" className="object-cover" />
                  ) : StreamIcon ? (
                    <StreamIcon aria-hidden className={cn("size-7", stream?.iconColor)} />
                  ) : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{listing.title}</span>
                  <span className="block truncate text-sm text-wl-ink-soft">
                    {listing.providerName} · {tStreams(listing.wasteType as WasteType)}
                  </span>
                  <span className="mt-0.5 inline-block rounded-md bg-wl-inverse px-1.5 py-0.5 font-mono text-xs tracking-wider text-wl-on-inverse">{listing.refCode}</span>
                </span>
                {!listing.isOwn ? <CheckCircle2 aria-label={t("form.found")} className="size-6 shrink-0 text-wl-lime-text" /> : null}
              </div>
            ) : null}
            {touched && !listing ? <p className="text-sm text-wl-danger">{t("form.needPost")}</p> : null}
          </>
        )}
      </section>

      {/* 2 · what went wrong */}
      <fieldset className="wl-card space-y-3 rounded-3xl border border-wl-border bg-wl-surface p-5">
        <legend className="sr-only">{t("reason")}</legend>
        <p aria-hidden className="flex items-center gap-2 font-display text-lg font-bold">
          <Step n={2} />
          {t("reason")}
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {REPORT_REASONS.map((r) => (
            <label
              key={r}
              className={cn(
                "flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border px-3 transition-colors",
                reason === r ? "border-wl-ink bg-wl-chrome-soft font-semibold" : "border-wl-border hover:border-wl-grey-300",
              )}
            >
              <input type="radio" name="report-reason" checked={reason === r} onChange={() => setReason(r)} className="size-5 accent-wl-ink" />
              {t(`reasons.${r}`)}
            </label>
          ))}
        </div>
        {touched && !reason ? <p className="text-sm text-wl-danger">{t("form.needReason")}</p> : null}
      </fieldset>

      {/* 3 · what happened */}
      <section aria-labelledby="rf-detail-h" className="wl-card space-y-3 rounded-3xl border border-wl-border bg-wl-surface p-5">
        <h2 id="rf-detail-h" className="flex items-center gap-2 font-display text-lg font-bold">
          <Step n={3} />
          {t("form.detailTitle")}
        </h2>
        <label htmlFor="rf-detail" className="block text-sm text-wl-ink-soft">
          {t("form.detailHint")}
        </label>
        <textarea
          id="rf-detail"
          rows={5}
          maxLength={MAX_REPORT_DETAIL}
          value={detail}
          onChange={(e) => setDetail(e.target.value)}
          aria-invalid={touched && detailShort ? true : undefined}
          aria-describedby="rf-detail-count"
          className="w-full rounded-2xl border border-wl-border bg-wl-surface px-4 py-3 text-base outline-none focus-visible:border-wl-ink"
        />
        <p id="rf-detail-count" className={cn("flex justify-between text-xs", touched && detailShort ? "text-wl-danger" : "text-wl-ink-muted")}>
          <span>{detailShort ? t("form.detailMin", { min: MIN_REPORT_DETAIL }) : ""}</span>
          <span>
            {detail.length}/{MAX_REPORT_DETAIL}
          </span>
        </p>
      </section>

      {/* 4 · screenshots */}
      <section aria-labelledby="rf-shots-h" className="wl-card space-y-3 rounded-3xl border border-wl-border bg-wl-surface p-5">
        <h2 id="rf-shots-h" className="flex items-center gap-2 font-display text-lg font-bold">
          <Step n={4} />
          {t("shots.title")}
          <span className="text-sm font-normal text-wl-ink-muted">{t("shots.count", { count: shots.length, max: MAX_REPORT_SCREENSHOTS })}</span>
        </h2>
        <p className="text-sm text-wl-ink-soft">{t("shots.hint")}</p>
        <ul className="grid grid-cols-3 gap-3">
          {shots.map((s, i) => (
            <li key={s.path} className="relative aspect-[3/4] overflow-hidden rounded-2xl border border-wl-border bg-wl-chrome-soft animate-fade-up">
              {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
              <img src={s.preview} alt={t("shots.alt", { n: i + 1 })} className="size-full object-cover" />
              <button
                type="button"
                onClick={() => removeShot(s)}
                aria-label={t("shots.remove", { n: i + 1 })}
                className="absolute top-1.5 right-1.5 inline-flex size-9 items-center justify-center rounded-full bg-wl-surface/90 text-wl-ink shadow"
              >
                <X aria-hidden className="size-4" />
              </button>
            </li>
          ))}
          {Array.from({ length: uploading }).map((_, i) => (
            <li key={`up-${i}`} className="flex aspect-[3/4] items-center justify-center rounded-2xl border border-wl-border bg-wl-chrome-soft">
              <Loader2 aria-hidden className="size-6 animate-spin text-wl-ink-soft" />
              <span className="sr-only">{t("shots.uploading")}</span>
            </li>
          ))}
          {shots.length + uploading < MAX_REPORT_SCREENSHOTS ? (
            <li>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex aspect-[3/4] w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-wl-grey-300 text-sm text-wl-ink-soft transition-colors hover:border-wl-ink hover:text-wl-ink"
              >
                {shots.length === 0 ? <Camera aria-hidden className="size-7" /> : <ImagePlus aria-hidden className="size-7" />}
                {t("shots.add")}
              </button>
            </li>
          ) : null}
        </ul>
        <input ref={fileRef} type="file" accept={ACCEPTED_PHOTO_TYPES.join(",")} multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => addFiles(e.target.files)} />
        <p aria-live="polite" className={cn("text-sm text-wl-danger", !shotProblemText && "sr-only")}>
          {shotProblemText}
        </p>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-md text-sm text-wl-ink-soft">{t("body")}</p>
        <Button type="submit" disabled={sending || uploading > 0} className="h-12 rounded-full px-6 text-base">
          {sending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
          {t("submit")}
        </Button>
      </div>
    </form>
  );
}

function Step({ n }: { n: number }) {
  return (
    <span aria-hidden className="flex size-7 items-center justify-center rounded-full bg-wl-lime text-sm font-bold text-wl-on-lime">
      {n}
    </span>
  );
}
