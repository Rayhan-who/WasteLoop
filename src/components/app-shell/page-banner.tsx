import type { ReactNode } from "react";

/**
 * Page header banner (premium redesign): deep charcoal with a soft lime
 * glow and a dotted texture, a bold display title, and optional content
 * (stats, actions) on the right. Fades up on load.
 */
export function PageBanner({ eyebrow, title, subtitle, children }: { eyebrow?: string; title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <section className="relative overflow-hidden bg-[linear-gradient(135deg,#161616_0%,#232323_55%,#2A2A2A_100%)] text-wl-on-inverse">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -top-24 right-[-6rem] size-80 animate-blob rounded-full bg-wl-lime/25 blur-3xl" />
        <div className="absolute inset-0 bg-[radial-gradient(rgb(255_255_255/0.07)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:linear-gradient(to_left,black,transparent_70%)]" />
      </div>
      <div className="relative mx-auto flex max-w-6xl animate-fade-up flex-col gap-4 px-4 pt-8 pb-14 md:flex-row md:items-end md:justify-between md:px-8 md:pt-10">
        <div className="space-y-1.5">
          {eyebrow ? (
            <p className="inline-flex items-center gap-2 text-sm text-wl-on-inverse-dim">
              <span aria-hidden className="size-1.5 rounded-full bg-wl-lime" />
              {eyebrow}
            </p>
          ) : null}
          <h1 className="font-display text-3xl font-bold tracking-tight text-wl-on-inverse md:text-4xl">{title}</h1>
          {subtitle ? <p className="max-w-2xl text-wl-on-inverse-dim">{subtitle}</p> : null}
        </div>
        {children}
      </div>
      {/* Curved edge into the page background. */}
      <svg aria-hidden viewBox="0 0 1440 48" preserveAspectRatio="none" className="absolute inset-x-0 -bottom-px block h-8 w-full text-wl-paper md:h-12">
        <path d="M0 48 C 360 0, 1080 64, 1440 12 L1440 48 Z" fill="currentColor" />
      </svg>
    </section>
  );
}
