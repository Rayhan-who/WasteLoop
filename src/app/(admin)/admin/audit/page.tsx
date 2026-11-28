import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("admin.tabs"))("audit") };
}

/** FR-11.3 the append-only audit log of every admin action. */
export default async function AuditPage() {
  const [t, format, supabase] = await Promise.all([getTranslations("admin.audit"), getFormatter(), createClient()]);
  const { data } = await supabase
    .from("admin_audit_log")
    .select("id, action, target_type, target_id, detail, created_at, actor:profiles!admin_audit_log_actor_id_fkey(display_name)")
    .order("created_at", { ascending: false })
    .limit(200);

  return (
    <div className="space-y-3">
      <p className="text-sm text-wl-ink-soft">{t("note")}</p>
      <div className="overflow-x-auto wl-card rounded-3xl border border-wl-border bg-wl-surface">
        <table className="w-full min-w-[40rem] text-sm">
          <caption className="sr-only">{t("caption")}</caption>
          <thead>
            <tr className="border-b border-wl-border text-left">
              <th scope="col" className="p-3 font-medium">{t("when")}</th>
              <th scope="col" className="p-3 font-medium">{t("who")}</th>
              <th scope="col" className="p-3 font-medium">{t("action")}</th>
              <th scope="col" className="p-3 font-medium">{t("target")}</th>
              <th scope="col" className="p-3 font-medium">{t("detail")}</th>
            </tr>
          </thead>
          <tbody>
            {(data ?? []).map((e) => {
              const actor = Array.isArray(e.actor) ? e.actor[0] : e.actor;
              return (
                <tr key={e.id} className="border-b border-wl-border align-top last:border-0">
                  <td className="p-3 whitespace-nowrap">{format.dateTime(new Date(e.created_at), { dateStyle: "short", timeStyle: "short" })}</td>
                  <td className="p-3">{actor?.display_name ?? "—"}</td>
                  <td className="p-3 font-mono text-xs">{e.action}</td>
                  <td className="p-3 font-mono text-xs">
                    {e.target_type}
                    {e.target_id ? ` ${e.target_id.slice(0, 8)}…` : ""}
                  </td>
                  <td className="max-w-xs p-3 font-mono text-xs break-words text-wl-ink-soft">{JSON.stringify(e.detail)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
