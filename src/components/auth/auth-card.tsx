import type { ReactNode } from "react";
import { Leaf } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The auth card (premium redesign): a frosted-glass panel with a lime leaf
 * mark, a bold title and the form, with links underneath. It floats over the
 * animated globe on large screens.
 */
export function AuthCard({
  title,
  subtitle,
  children,
  below,
  wide,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  /** Rendered in the card's footer, e.g. "Forgot password?" / "Not a member?". */
  below?: ReactNode;
  /** Register needs more room for the role cards. */
  wide?: boolean;
}) {
  return (
    <div className={cn("w-full", wide ? "max-w-lg" : "max-w-md")}>
      <div className="relative overflow-hidden rounded-[2rem] border border-wl-border bg-wl-surface/92 shadow-[0_40px_80px_-30px_rgb(16_24_16/0.45)] backdrop-blur-2xl">
        {/* thin lime light along the top edge */}
        <span aria-hidden className="absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-wl-lime to-transparent" />
        <div className="px-6 pt-8 pb-2 sm:px-9">
          <span aria-hidden className="flex size-12 items-center justify-center rounded-2xl bg-wl-lime text-wl-on-lime shadow-[0_10px_24px_-10px_color-mix(in_oklch,var(--wl-lime-mark)_80%,transparent)]">
            <Leaf className="size-6" />
          </span>
          <h2 className="mt-5 font-display text-3xl font-bold tracking-tight">{title}</h2>
          {subtitle ? <p className="mt-1.5 text-sm text-wl-ink-soft">{subtitle}</p> : null}
        </div>
        <div className="px-6 pt-5 pb-8 sm:px-9">{children}</div>
        {below ? <div className="space-y-1 border-t border-wl-border bg-wl-chrome-soft/50 px-6 py-4 text-center text-sm text-wl-ink-soft sm:px-9">{below}</div> : null}
      </div>
    </div>
  );
}
