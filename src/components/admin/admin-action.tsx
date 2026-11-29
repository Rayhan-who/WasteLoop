"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { ActionResult } from "@/lib/actions/result";
import { cn } from "@/lib/utils";

/**
 * A moderation button with a confirmation dialog and an optional note.
 * `action` is a Server Action bound to its target on the server.
 */
export function AdminAction({
  label,
  title,
  body,
  confirmLabel,
  action,
  note = "optional",
  tone = "default",
  confirmWord,
}: {
  label: string;
  title: string;
  body?: string;
  confirmLabel: string;
  action: (note: string) => Promise<ActionResult>;
  note?: "none" | "optional" | "required";
  tone?: "default" | "danger" | "primary";
  /** For irreversible actions: the admin must type this word (e.g. "DELETE") to enable the button. */
  confirmWord?: string;
}) {
  const t = useTranslations("admin");
  const tErr = useTranslations("formErrors");
  const tc = useTranslations("common");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [typed, setTyped] = useState("");
  const [pending, startTransition] = useTransition();

  const confirm = () =>
    startTransition(async () => {
      const result = await action(text);
      if (!result.ok) {
        toast.error(tErr(result.error));
        return;
      }
      toast.success(t("done"));
      setOpen(false);
      setText("");
      setTyped("");
      router.refresh();
    });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          size="sm"
          variant={tone === "primary" ? "default" : "outline"}
          className={cn("h-9 rounded-full px-3", tone === "danger" && "border-wl-danger/40 text-wl-danger")}
        >
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={tc("close")}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {body ? <DialogDescription>{body}</DialogDescription> : null}
        </DialogHeader>
        {note !== "none" ? (
          <div className="space-y-1.5">
            <label htmlFor="admin-note" className="text-sm font-medium">
              {t("note")} {note === "optional" ? <span className="font-normal text-wl-ink-muted">({tc("optional")})</span> : null}
            </label>
            <textarea
              id="admin-note"
              rows={3}
              maxLength={1000}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="w-full rounded-xl border border-wl-border bg-wl-surface px-3 py-2 text-base outline-none focus-visible:border-wl-ink"
            />
          </div>
        ) : null}
        {confirmWord ? (
          <div className="space-y-1.5">
            <label htmlFor="admin-confirm-word" className="text-sm font-medium">
              {t("typeToConfirm", { word: confirmWord })}
            </label>
            <input
              id="admin-confirm-word"
              autoComplete="off"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              className="h-11 w-full rounded-xl border border-wl-border bg-wl-surface px-3 font-mono text-base outline-none focus-visible:border-wl-ink"
            />
          </div>
        ) : null}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            {tc("cancel")}
          </Button>
          <Button
            disabled={pending || (note === "required" && !text.trim()) || (confirmWord !== undefined && typed.trim() !== confirmWord)}
            onClick={confirm}
            className={cn(tone === "danger" && "bg-wl-danger text-wl-on-inverse hover:bg-wl-danger/90")}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
