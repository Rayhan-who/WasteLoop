"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { MessageSquare, SendHorizontal } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { markMessagesReadAction, sendMessageAction } from "@/lib/actions/exchange";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

export type ChatMessage = { id: string; sender_id: string; body: string; created_at: string };

/**
 * FR-5.3 in-app messaging between the two parties of an accepted request.
 * New messages arrive live through Supabase Realtime (RLS limits the stream
 * to the two parties). Sending goes through a Server Action.
 */
export function Chat({
  requestId,
  userId,
  otherName,
  initial,
  canSend,
}: {
  requestId: string;
  userId: string;
  otherName: string;
  initial: ChatMessage[];
  canSend: boolean;
}) {
  const t = useTranslations("exchange.chat");
  const tErr = useTranslations("formErrors");
  const format = useFormatter();
  const [messages, setMessages] = useState<ChatMessage[]>(initial);
  const [draft, setDraft] = useState("");
  const [pending, startTransition] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void markMessagesReadAction(requestId);
    const supabase = createClient();
    const channel = supabase
      .channel(`messages:${requestId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `request_id=eq.${requestId}` },
        (payload) => {
          const m = payload.new as ChatMessage;
          setMessages((list) => (list.some((x) => x.id === m.id) ? list : [...list, m]));
          if (m.sender_id !== userId) void markMessagesReadAction(requestId);
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [requestId, userId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length]);

  const send = () => {
    const body = draft.trim();
    if (!body) return;
    startTransition(async () => {
      const result = await sendMessageAction(requestId, body);
      if (!result.ok) {
        toast.error(tErr(result.error));
        return;
      }
      setDraft("");
      setMessages((list) =>
        list.some((x) => x.id === result.data.id)
          ? list
          : [...list, { id: result.data.id, sender_id: userId, body, created_at: new Date().toISOString() }],
      );
    });
  };

  return (
    <section aria-labelledby="chat-heading" className="flex flex-col wl-card rounded-3xl border border-wl-border bg-wl-surface">
      <h2 id="chat-heading" className="flex items-center gap-2 border-b border-wl-border px-5 py-4 text-lg font-medium">
        <MessageSquare aria-hidden className="size-5" />
        {t("title", { name: otherName })}
      </h2>
      <div role="log" aria-live="polite" aria-label={t("log")} className="max-h-[28rem] min-h-48 space-y-2 overflow-y-auto p-4">
        {messages.length === 0 ? <p className="py-8 text-center text-sm text-wl-ink-muted">{t("empty")}</p> : null}
        {messages.map((m) => {
          const mine = m.sender_id === userId;
          return (
            <div key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
              <div className={cn("max-w-[80%] rounded-2xl px-3 py-2", mine ? "rounded-br-md bg-wl-lime text-wl-on-lime" : "rounded-bl-md bg-wl-chrome-soft text-wl-ink")}>
                <p className="text-sm whitespace-pre-line">
                  <span className="sr-only">{mine ? t("you") : otherName}: </span>
                  {m.body}
                </p>
                <p className={cn("mt-0.5 text-[11px]", mine ? "text-wl-on-lime/75" : "text-wl-ink-muted")}>
                  {format.dateTime(new Date(m.created_at), { timeStyle: "short", dateStyle: "short" })}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>
      {canSend ? (
        <form
          className="flex gap-2 border-t border-wl-border p-3"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <label htmlFor="chat-input" className="sr-only">
            {t("placeholder")}
          </label>
          <textarea
            id="chat-input"
            rows={1}
            maxLength={2000}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            placeholder={t("placeholder")}
            className="min-h-11 flex-1 resize-none rounded-xl border border-wl-border bg-wl-surface px-3 py-2.5 text-base outline-none focus-visible:border-wl-ink"
          />
          <Button type="submit" size="icon" className="size-11 rounded-full" disabled={pending || !draft.trim()} aria-label={t("send")}>
            <SendHorizontal aria-hidden className="size-5" />
          </Button>
        </form>
      ) : (
        <p className="border-t border-wl-border p-3 text-center text-sm text-wl-ink-muted">{t("closed")}</p>
      )}
    </section>
  );
}
