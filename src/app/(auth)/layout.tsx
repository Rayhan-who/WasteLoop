import { getFormatter, getTranslations } from "next-intl/server";
import { AuthScene } from "@/components/auth/auth-scene";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { Logo } from "@/components/layout/logo";
import { CountUp } from "@/components/motion/count-up";
import { WASTE_STREAM_STYLES } from "@/lib/design/streams";
import { WASTE_TYPES } from "@/lib/domain";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

/**
 * (auth): login, register, forgot and reset password. Premium redesign: a
 * hero with a bold three-line headline, live WasteLoop numbers and an
 * animated globe of the six waste streams, next to a glass form card.
 * On phones the headline is compact and the form comes first.
 */
export default async function AuthLayout({ children }: LayoutProps<"/">) {
  const [t, tFooter, tStreams, format, supabase] = await Promise.all([getTranslations("auth.panel"), getTranslations("footer"), getTranslations("streams"), getFormatter(), createClient()]);
  // Public counters (anon-readable). Optional: zeros on failure (§4.3).
  const stats = (await supabase.rpc("public_impact_stats")).data?.[0];
  const kg = Math.round(Number(stats?.kg_diverted ?? 0));
  const live = Number(stats?.active_listings ?? 0);
  const handovers = Number(stats?.completed_exchanges ?? 0);
  const year = new Date().getFullYear();

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-wl-paper">
      {/* living background: drifting lime blobs over a dotted texture */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="wl-dots absolute inset-0 [mask-image:radial-gradient(ellipse_at_top_left,black_20%,transparent_70%)]" />
        <div className="absolute -top-40 -left-32 size-[34rem] animate-blob rounded-full bg-wl-lime/30 blur-3xl dark:bg-wl-lime/10" />
        <div className="absolute -right-40 -bottom-48 size-[36rem] animate-blob rounded-full bg-wl-success/20 blur-3xl [animation-delay:-9s] dark:bg-wl-success/10" />
      </div>

      <header className="relative z-10 flex items-center justify-between px-4 py-4 sm:px-8">
        <Logo />
        <LanguageSwitcher />
      </header>

      <main id="main" className="relative z-10 flex flex-1 items-center">
        <div className="mx-auto grid w-full max-w-7xl items-center gap-10 px-4 pb-12 sm:px-8 lg:grid-cols-[1.15fr_1fr] lg:gap-12">
          <section aria-labelledby="auth-panel-title" className="flex flex-col items-center text-center lg:items-start lg:text-left">
            <p className="inline-flex animate-fade-up items-center gap-2 rounded-full border border-wl-border bg-wl-surface/80 px-3 py-1.5 text-xs font-medium shadow-[var(--shadow-card)] backdrop-blur">
              <span className="size-2 animate-pulse-ring rounded-full bg-wl-lime-mark" />
              {t("badge", { kg: format.number(kg) })}
            </p>
            <h1
              id="auth-panel-title"
              className="mt-5 animate-fade-up font-display text-4xl leading-[1.05] font-extrabold tracking-tight text-wl-ink [animation-delay:80ms] sm:text-5xl xl:text-6xl"
            >
              <span className="block">{t("line1")}</span>
              <span className="block">{t("line2")}</span>
              <span className="block">
                {t("line3a")}{" "}
                <span className="relative inline-block text-wl-lime-text">
                  {t("line3b")}
                  <svg aria-hidden viewBox="0 0 200 12" preserveAspectRatio="none" className="absolute -bottom-1 left-0 h-3 w-full text-wl-lime">
                    <path d="M2 9 C 50 2, 150 2, 198 7" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" className="[stroke-dasharray:220] [stroke-dashoffset:220] animate-[wl-draw_1s_0.6s_cubic-bezier(0.22,1,0.36,1)_forwards]" />
                  </svg>
                </span>
              </span>
            </h1>
            <p className="mt-5 hidden max-w-lg animate-fade-up text-lg text-wl-ink-soft [animation-delay:160ms] sm:block">{t("body")}</p>

            {/* live numbers */}
            <dl className="mt-8 hidden animate-fade-up grid-cols-3 gap-6 [animation-delay:240ms] sm:grid">
              <div>
                <dd className="font-display text-3xl font-bold">
                  <CountUp value={kg} />
                </dd>
                <dt className="text-sm text-wl-ink-soft">{t("statKg")}</dt>
              </div>
              <div className="border-l border-wl-border pl-6">
                <dd className="font-display text-3xl font-bold">
                  <CountUp value={live} />
                </dd>
                <dt className="text-sm text-wl-ink-soft">{t("statLive")}</dt>
              </div>
              <div className="border-l border-wl-border pl-6">
                <dd className="font-display text-3xl font-bold">
                  <CountUp value={handovers} />
                </dd>
                <dt className="text-sm text-wl-ink-soft">{t("statHandovers")}</dt>
              </div>
            </dl>

            {/* the six streams */}
            <ul className="mt-8 hidden flex-wrap items-center gap-2 lg:flex" aria-label={t("streamsLabel")}>
              {WASTE_TYPES.map((type, i) => {
                const style = WASTE_STREAM_STYLES[type];
                const Icon = style.icon;
                return (
                  <li
                    key={type}
                    className={cn("inline-flex animate-fade-up items-center gap-1.5 rounded-full border border-wl-border bg-wl-surface/80 py-1 pr-3 pl-1 text-xs backdrop-blur")}
                    style={{ animationDelay: `${320 + i * 60}ms` }}
                  >
                    <span className={cn("flex size-6 items-center justify-center rounded-full", style.tint)}>
                      <Icon aria-hidden className={cn("size-3.5", style.iconColor)} />
                    </span>
                    {tStreams(type)}
                  </li>
                );
              })}
            </ul>
          </section>

          <div className="relative flex w-full justify-center lg:justify-end">
            {/* the animated globe sits behind the card on large screens */}
            <div className="pointer-events-none absolute top-1/2 left-1/2 hidden w-[46rem] -translate-x-1/2 -translate-y-1/2 xl:block">
              <AuthScene kg={kg} live={live} handovers={handovers} />
            </div>
            <div className="relative w-full animate-fade-up [animation-delay:120ms] xl:flex xl:justify-center">{children}</div>
          </div>
        </div>
      </main>

      {/* The "connection platform only" notice (Build Prompt §0) and copyright. */}
      <footer className="relative z-10 border-t border-wl-border px-4 py-5 text-center text-xs leading-relaxed text-wl-ink-muted sm:px-8">
        <p className="mx-auto max-w-3xl">{tFooter("platformNotice")}</p>
        <p className="mt-1">{tFooter("copyright", { year })}</p>
      </footer>
    </div>
  );
}
