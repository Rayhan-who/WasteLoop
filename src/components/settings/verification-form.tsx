"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, Clock, FileUp, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { FormError } from "@/components/forms/form-alert";
import { TextField } from "@/components/forms/text-field";
import { Button } from "@/components/ui/button";
import type { FormErrorCode } from "@/lib/actions/result";
import { submitVerificationAction } from "@/lib/actions/verification";
import type { VerificationStatus } from "@/lib/domain";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const ACCEPTED = ["application/pdf", "image/jpeg", "image/png"];
const MAX_BYTES = 10 * 1024 * 1024;

/**
 * FR-2.1 organisation verification: legal name, registration number and a
 * document (trade licence, NGO registration…) uploaded to the private
 * verification-docs bucket. Shows the current status and any reviewer note.
 */
export function VerificationForm({
  userId,
  current,
}: {
  userId: string;
  current: { status: VerificationStatus; legalName: string; registrationNumber: string; documentPath: string | null; note: string | null } | null;
}) {
  const t = useTranslations("settings.verification");
  const tStatus = useTranslations("verificationStatus");
  const tc = useTranslations("common");
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [legalName, setLegalName] = useState(current?.legalName ?? "");
  const [registrationNumber, setRegistrationNumber] = useState(current?.registrationNumber ?? "");
  const [documentPath, setDocumentPath] = useState<string | null>(current?.documentPath ?? null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<FormErrorCode | null>(null);
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [pending, startTransition] = useTransition();
  const status = current?.status ?? "unsubmitted";

  async function upload(file: File) {
    setError(null);
    if (!ACCEPTED.includes(file.type) || file.size > MAX_BYTES) {
      toast.error(t("fileRules"));
      return;
    }
    setUploading(true);
    const ext = file.type === "application/pdf" ? "pdf" : file.type === "image/png" ? "png" : "jpg";
    const path = `${userId}/${crypto.randomUUID()}.${ext}`;
    const { error: uploadError } = await createClient().storage.from("verification-docs").upload(path, file, { contentType: file.type });
    setUploading(false);
    if (uploadError) {
      toast.error(t("uploadFailed"));
      return;
    }
    setDocumentPath(path);
    setFileName(file.name);
  }

  const submit = () =>
    startTransition(async () => {
      setError(null);
      setFieldError(undefined);
      if (!documentPath) {
        setError("validation");
        return;
      }
      const result = await submitVerificationAction({ legalName, registrationNumber, documentPath });
      if (!result.ok) {
        setError(result.error);
        setFieldError(result.fieldErrors?.legalName);
        return;
      }
      toast.success(t("submitted"));
      router.refresh();
    });

  const badge = {
    approved: { icon: BadgeCheck, cls: "bg-wl-success-tint text-wl-success" },
    pending: { icon: Clock, cls: "bg-wl-pending-tint text-wl-pending-text" },
    rejected: { icon: TriangleAlert, cls: "bg-wl-chrome-soft text-wl-danger" },
    more_info: { icon: TriangleAlert, cls: "bg-wl-pending-tint text-wl-pending-text" },
    unsubmitted: { icon: FileUp, cls: "bg-wl-chrome-soft text-wl-ink-soft" },
  }[status];
  const Icon = badge.icon;

  return (
    <div className="space-y-4">
      <p className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm", badge.cls)}>
        <Icon aria-hidden className="size-4" />
        {tStatus(status)}
      </p>
      {current?.note && (status === "rejected" || status === "more_info") ? (
        <p className="rounded-xl bg-wl-pending-tint p-3 text-sm text-wl-pending-text">
          <span className="font-medium">{t("reviewerNote")}: </span>
          {current.note}
        </p>
      ) : null}
      {status === "approved" ? <p className="text-sm text-wl-ink-soft">{t("approvedHint")}</p> : null}

      <FormError code={error} />
      <TextField label={t("legalName")} value={legalName} onChange={(e) => setLegalName(e.target.value)} error={fieldError} maxLength={160} />
      <TextField label={t("registrationNumber")} optional value={registrationNumber} onChange={(e) => setRegistrationNumber(e.target.value)} maxLength={60} />

      <div className="space-y-1.5">
        <p className="text-sm font-medium">{t("document")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" className="rounded-full" disabled={uploading} onClick={() => fileRef.current?.click()}>
            <FileUp aria-hidden className="size-4" />
            {uploading ? t("uploading") : documentPath ? t("replaceDocument") : t("chooseDocument")}
          </Button>
          <span className="text-sm text-wl-ink-soft">{fileName ?? (documentPath ? t("documentOnFile") : t("noDocument"))}</span>
        </div>
        <p className="text-xs text-wl-ink-muted">{t("fileRules")}</p>
        <input
          ref={fileRef}
          type="file"
          accept={ACCEPTED.join(",")}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void upload(f);
            e.target.value = "";
          }}
        />
      </div>

      <Button className="rounded-full" disabled={pending || uploading || !legalName.trim() || !documentPath} onClick={submit}>
        {pending ? tc("saving") : status === "approved" ? t("updateApproved") : status === "pending" ? t("update") : t("submit")}
      </Button>
    </div>
  );
}
