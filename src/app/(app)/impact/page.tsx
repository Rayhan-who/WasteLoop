import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, Building2, Cloud, Flame, Handshake, Leaf, PackageCheck, Utensils, Zap } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { PageBanner } from "@/components/app-shell/page-banner";
import { ResourceCalculator } from "@/components/impact/resource-calculator";
import { StreamChip } from "@/components/listings/stream-chip";
import { Button } from "@/components/ui/button";
import { WASTE_TYPES, type WasteType } from "@/lib/domain";
import { KG_PER_MEAL } from "@/lib/impact/conversion";
import { RESOURCE_FACTORS, energyPotential } from "@/lib/impact/resources";
import { getCurrentProfile } from "@/lib/profile";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("impact"))("title") };
}

/**
 * FR-10.x personal impact: kilograms kept out of landfill (as giver and as
 * collector), by stream, by month, and meals for edible food. Impact rows are
 * written when a handover completes, using the documented kg conversion.
 * Only the user's own rows are read (RLS), so aggregating them here is cheap.
 *
 * Organisations (a profile with an organisation name, or a verification
 * record) also get a dashboard: completed exchanges, partners, CO₂ avoided
 * and the energy their waste could produce, plus a resource calculator
 * (src/lib/impact/resources.ts).
 */
export default async function ImpactPage() {
  const [t, format, user, profile, supabase] = await Promise.all([getTranslations("impact"), getFormatter(), getCurrentUser(), getCurrentProfile(), createClient()]);
  const [{ data }, community, { data: org }] = await Promise.all([
    supabase.from("impact_records").select("role_side, waste_type, quantity_kg, diverted_at").eq("user_id", user?.id ?? "").order("diverted_at").limit(2000),
    supabase.rpc("public_impact_stats"),
    supabase.from("organisations").select("legal_name, verification_status").eq("owner_id", user?.id ?? "").maybeSingle(),
  ]);
  const orgName = org?.legal_name ?? profile?.org_name ?? null;
  const isOrg = Boolean(orgName);
  const rows = data ?? [];
  const kg = (filter: (r: (typeof rows)[number]) => boolean) => rows.filter(filter).reduce((s, r) => s + Number(r.quantity_kg), 0);

  const total = kg(() => true);
  const given = kg((r) => r.role_side === "provider");
  const collected = kg((r) => r.role_side === "taker");
  const byStream = WASTE_TYPES.map((type) => ({ type, kg: kg((r) => r.waste_type === type) })).filter((s) => s.kg > 0);
  const meals = Math.floor(kg((r) => r.waste_type === "edible_food") / KG_PER_MEAL);

  // Last six months, oldest first.
  const now = new Date();
  const months = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1)));
  const monthly = months.map((m) => ({
    month: m,
    kg: kg((r) => {
      const d = new Date(r.diverted_at);
      return d.getUTCFullYear() === m.getUTCFullYear() && d.getUTCMonth() === m.getUTCMonth();
    }),
  }));
  const peak = Math.max(1, ...monthly.map((m) => m.kg));
  const n = (v: number) => format.number(v, { maximumFractionDigits: 1 });
  const communityKg = Number(community.data?.[0]?.kg_diverted ?? 0);

  // Organisation dashboard figures (only fetched for organisations).
  const kgByStream = Object.fromEntries(byStream.map((s) => [s.type, s.kg])) as Partial<Record<WasteType, number>>;
  const potential = energyPotential(kgByStream);
  let exchanges = 0;
  let partners = 0;
  if (isOrg) {
    const { data: mine } = await supabase.rpc("my_requests", {});
    const done = (mine ?? []).filter((r) => r.pickup_status === "completed");
    exchanges = done.length;
    partners = new Set(done.map((r) => r.counterpart_id).filter(Boolean)).size;
  }
  const F = RESOURCE_FACTORS;

  return (
    <>
      <PageBanner eyebrow={t("eyebrow")} title={t("title")} subtitle={t("subtitle")} />
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 md:px-8">
        {isOrg ? (
          <section aria-labelledby="org-dashboard" className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Building2 aria-hidden className="size-6 text-wl-ink-soft" />
              <h2 id="org-dashboard" className="text-lg font-medium">
                {t("org.title", { name: orgName ?? "" })}
              </h2>
              {org?.verification_status === "approved" ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-wl-success-tint px-2.5 py-0.5 text-xs text-wl-success">
                  <BadgeCheck aria-hidden className="size-3.5" />
                  {t("org.verified")}
                </span>
              ) : null}
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { icon: PackageCheck, label: t("org.exchanges"), value: format.number(exchanges) },
                { icon: Handshake, label: t("org.partners"), value: format.number(partners) },
                { icon: Cloud, label: t("org.co2"), value: t("org.co2Value", { kg: n(potential.co2eKg) }) },
              ].map((tile) => (
                <div key={tile.label} className="wl-card rounded-3xl border border-wl-border bg-wl-surface p-5">
                  <p className="flex items-center gap-2 text-sm text-wl-ink-soft">
                    <tile.icon aria-hidden className="size-4" />
                    {tile.label}
                  </p>
                  <p className="mt-1 text-2xl font-medium">{tile.value}</p>
                </div>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="wl-card rounded-3xl border border-wl-border bg-wl-surface p-5">
                <p className="flex items-center gap-2 text-sm text-wl-ink-soft">
                  <Zap aria-hidden className="size-4" />
                  {t("org.electricity")}
                </p>
                <p className="mt-1 text-3xl font-medium text-wl-success">{t("org.kwh", { kwh: n(potential.electricityKwh) })}</p>
                <p className="mt-1 text-xs text-wl-ink-muted">{t("org.electricityHint")}</p>
              </div>
              <div className="wl-card rounded-3xl border border-wl-border bg-wl-surface p-5">
                <p className="flex items-center gap-2 text-sm text-wl-ink-soft">
                  <Flame aria-hidden className="size-4" />
                  {t("org.gas")}
                </p>
                <p className="mt-1 text-3xl font-medium text-wl-success">{t("org.cylinders", { count: potential.lpgCylinders, formatted: n(potential.lpgCylinders) })}</p>
                <p className="mt-1 text-xs text-wl-ink-muted">{t("org.gasHint", { m3: n(potential.biogasM3) })}</p>
              </div>
            </div>
          </section>
        ) : (
          <p className="flex items-start gap-3 wl-card rounded-3xl border border-wl-border bg-wl-surface p-4 text-sm text-wl-ink-soft">
            <Building2 aria-hidden className="mt-0.5 size-5 shrink-0" />
            <span>
              {t("org.unlock")}{" "}
              <Link href="/settings#settings-profile" className="font-medium text-wl-ink underline underline-offset-4">
                {t("org.unlockCta")}
              </Link>
            </span>
          </p>
        )}

        {rows.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-wl-grey-200 bg-wl-surface px-6 py-14 text-center">
            <Leaf aria-hidden className="size-10 text-wl-success" />
            <h2 className="text-lg font-medium">{t("emptyTitle")}</h2>
            <p className="max-w-sm text-wl-ink-soft">{t("emptyBody")}</p>
            <Button asChild className="rounded-full">
              <Link href="/marketplace">{t("emptyCta")}</Link>
            </Button>
          </div>
        ) : (
          <>
            <section aria-label={t("totalsLabel")} className="grid gap-3 sm:grid-cols-3">
              <div className="wl-card rounded-3xl border border-wl-border bg-wl-surface p-5">
                <p className="text-sm text-wl-ink-soft">{t("total")}</p>
                <p className="text-3xl font-medium text-wl-success">{t("kg", { kg: n(total) })}</p>
              </div>
              <div className="wl-card rounded-3xl border border-wl-border bg-wl-surface p-5">
                <p className="text-sm text-wl-ink-soft">{t("given")}</p>
                <p className="text-2xl font-medium">{t("kg", { kg: n(given) })}</p>
              </div>
              <div className="wl-card rounded-3xl border border-wl-border bg-wl-surface p-5">
                <p className="text-sm text-wl-ink-soft">{t("collected")}</p>
                <p className="text-2xl font-medium">{t("kg", { kg: n(collected) })}</p>
              </div>
            </section>

            {meals > 0 ? (
              <p className="flex items-center gap-3 rounded-2xl bg-wl-success-tint p-4 text-wl-success">
                <Utensils aria-hidden className="size-6 shrink-0" />
                {t("meals", { count: meals, formatted: format.number(meals) })}
              </p>
            ) : null}

            <div className="grid gap-4 lg:grid-cols-2">
              <section aria-labelledby="impact-streams" className="space-y-3 wl-card rounded-3xl border border-wl-border bg-wl-surface p-5">
                <h2 id="impact-streams" className="font-medium">
                  {t("byStream")}
                </h2>
                <ul className="space-y-3">
                  {byStream.map((s) => (
                    <li key={s.type} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <StreamChip type={s.type as WasteType} />
                        <span className="text-sm font-medium">{t("kg", { kg: n(s.kg) })}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-wl-chrome-soft" aria-hidden>
                        <div className="h-full rounded-full bg-wl-success" style={{ width: `${Math.max(4, (s.kg / total) * 100)}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>

              <section aria-labelledby="impact-months" className="space-y-3 wl-card rounded-3xl border border-wl-border bg-wl-surface p-5">
                <h2 id="impact-months" className="font-medium">
                  {t("byMonth")}
                </h2>
                <table className="sr-only">
                  <caption>{t("byMonth")}</caption>
                  <tbody>
                    {monthly.map((m) => (
                      <tr key={m.month.toISOString()}>
                        <th scope="row">{format.dateTime(m.month, { month: "long", year: "numeric", timeZone: "UTC" })}</th>
                        <td>{t("kg", { kg: n(m.kg) })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div aria-hidden className="flex h-40 items-end gap-2">
                  {monthly.map((m) => (
                    <div key={m.month.toISOString()} className="flex flex-1 flex-col items-center gap-1">
                      <span className="text-[11px] text-wl-ink-soft">{m.kg > 0 ? n(m.kg) : ""}</span>
                      <div className="w-full rounded-t-md bg-wl-success" style={{ height: `${m.kg > 0 ? Math.max(6, (m.kg / peak) * 112) : 2}px`, opacity: m.kg > 0 ? 1 : 0.25 }} />
                      <span className="text-[11px] text-wl-ink-muted">{format.dateTime(m.month, { month: "short", timeZone: "UTC" })}</span>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </>
        )}

        {isOrg ? <ResourceCalculator myTotals={kgByStream} /> : null}

        <section aria-labelledby="impact-community" className="wl-card rounded-3xl border border-wl-border bg-wl-surface p-5">
          <h2 id="impact-community" className="text-xs tracking-wide text-wl-ink-muted uppercase">
            {t("community")}
          </h2>
          <p className="mt-1 text-2xl font-medium text-wl-success">{t("kg", { kg: n(communityKg) })}</p>
        </section>

        <details className="wl-card rounded-3xl border border-wl-border bg-wl-surface p-5 text-sm">
          <summary className="cursor-pointer font-medium">{t("howCalculated")}</summary>
          <p className="mt-2 text-wl-ink-soft">{t("howBody")}</p>
          <table className="mt-3 w-full">
            <thead>
              <tr className="border-b border-wl-border text-left">
                <th className="py-1 font-medium">{t("unit")}</th>
                <th className="py-1 font-medium">{t("rule")}</th>
              </tr>
            </thead>
            <tbody>
              {(["kg", "litre", "item", "bag"] as const).map((u) => (
                <tr key={u} className="border-b border-wl-border last:border-0">
                  <td className="py-1.5">{t(`units.${u}`)}</td>
                  <td className="py-1.5">{t(`rules.${u}`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>

        {isOrg ? (
          <details className="wl-card rounded-3xl border border-wl-border bg-wl-surface p-5 text-sm">
            <summary className="cursor-pointer font-medium">{t("assumptions.title")}</summary>
            <p className="mt-2 text-wl-ink-soft">{t("assumptions.body")}</p>
            <ul className="mt-3 list-disc space-y-1.5 pl-5">
              <li>{t("assumptions.biogas", { food: F.biogasM3PerKg.edible_food ?? 0, organic: F.biogasM3PerKg.organic_compostable ?? 0 })}</li>
              <li>{t("assumptions.electricity", { kwh: F.biogasKwhPerM3, pct: Math.round(F.generatorEfficiency * 100) })}</li>
              <li>{t("assumptions.gas", { lpg: F.lpgKgPerBiogasM3, cylinder: F.lpgCylinderKg })}</li>
              <li>{t("assumptions.compost", { food: F.compostKgPerKg.edible_food ?? 0, organic: F.compostKgPerKg.organic_compostable ?? 0 })}</li>
              <li>{t("assumptions.plastic", { kg: F.recycledPlasticKgPerKg })}</li>
              <li>{t("assumptions.biodiesel", { litres: F.biodieselLitresPerKg, kwh: F.biodieselKwhPerLitre })}</li>
              <li>{t("assumptions.recycling", { paper: F.recycledPaperKgPerKg, glass: F.recycledGlassMetalKgPerKg })}</li>
              <li>{t("assumptions.co2", { food: F.co2eKgPerKg.edible_food, plastic: F.co2eKgPerKg.plastic_recyclable, oil: F.co2eKgPerKg.energy_feedstock })}</li>
              <li>{t("assumptions.co2Extra", { paper: F.co2eKgPerKg.paper_cardboard, glass: F.co2eKgPerKg.glass_metal })}</li>
            </ul>
          </details>
        ) : null}
      </div>
    </>
  );
}
