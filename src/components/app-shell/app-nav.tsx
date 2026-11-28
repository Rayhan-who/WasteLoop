"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { APP_NAV } from "@/lib/nav";
import { cn } from "@/lib/utils";

type NavProps = {
  /** Labels of the items this user may see (computed on the server from roles). */
  items: (typeof APP_NAV)[number]["label"][];
  unread: number;
};

function useNav(items: NavProps["items"]) {
  const pathname = usePathname();
  return APP_NAV.filter((i) => items.includes(i.label)).map((i) => ({ ...i, active: i.match.test(pathname) }));
}

function UnreadDot({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span
      aria-hidden
      className={cn(
        "absolute flex min-w-4 items-center justify-center rounded-full bg-wl-danger px-1 text-[10px] leading-4 font-medium text-wl-on-inverse",
        className,
      )}
    >
      {count > 9 ? "9+" : count}
    </span>
  );
}

/** Desktop sidebar (md and up). */
export function SidebarNav({ items, unread }: NavProps) {
  const t = useTranslations("nav");
  const tCommon = useTranslations("common");
  const nav = useNav(items);

  return (
    <nav aria-label={tCommon("mainNavigation")} className="sticky top-16 hidden h-[calc(100dvh-4rem)] w-60 shrink-0 flex-col gap-1 border-r border-wl-border bg-wl-surface/70 p-3 backdrop-blur md:flex print:hidden">
      {nav.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.active ? "page" : undefined}
          className={cn(
            "group relative flex min-h-11 items-center gap-3 rounded-2xl px-3 text-sm transition-colors",
            item.active ? "font-medium text-wl-on-lime" : "text-wl-ink-soft hover:bg-wl-chrome-soft hover:text-wl-ink",
          )}
        >
          {/* The lime pill glides to the active item. */}
          {item.active ? (
            <motion.span layoutId="sidebar-active" aria-hidden className="absolute inset-0 rounded-2xl bg-wl-lime" transition={{ type: "spring", stiffness: 420, damping: 34 }} />
          ) : null}
          <item.icon aria-hidden className="relative size-5 transition-transform duration-300 group-hover:scale-110" />
          <span className="relative">{t(item.label)}</span>
          {item.label === "notifications" && unread > 0 ? (
            <span className="relative ml-auto">
              <UnreadDot count={unread} className="static" />
            </span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}

/** Mobile bottom tab bar (below md), like a native app. */
export function BottomTabs({ items, unread }: NavProps) {
  const t = useTranslations("nav");
  const tCommon = useTranslations("common");
  const tabs = useNav(items)
    .filter((i) => i.tab)
    .slice(0, 5);

  return (
    <nav
      aria-label={tCommon("mainNavigation")}
      className="wl-glass fixed inset-x-0 bottom-0 z-40 border-t border-wl-border pb-[env(safe-area-inset-bottom)] md:hidden print:hidden"
    >
      <ul className="grid" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
        {tabs.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              className={cn(
                "flex min-h-16 flex-col items-center justify-center gap-0.5 text-[11px]",
                item.active ? "font-medium text-wl-ink" : "text-wl-ink-muted",
              )}
            >
              <span className="relative flex h-8 w-14 items-center justify-center">
                {item.active ? (
                  <motion.span layoutId="tab-active" aria-hidden className="absolute inset-0 rounded-full bg-wl-lime" transition={{ type: "spring", stiffness: 420, damping: 34 }} />
                ) : null}
                <item.icon aria-hidden className={cn("relative size-5", item.active && "stroke-[2.25] text-wl-on-lime")} />
                {item.label === "notifications" ? <UnreadDot count={unread} className="-top-1.5 -right-2.5" /> : null}
              </span>
              {t(item.label)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
