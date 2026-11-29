"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/admin", key: "overview", exact: true },
  { href: "/admin/users", key: "users" },
  { href: "/admin/exchanges", key: "exchanges" },
  { href: "/admin/reports", key: "reports" },
  { href: "/admin/verifications", key: "verifications" },
  { href: "/admin/listings", key: "listings" },
  { href: "/admin/audit", key: "audit" },
] as const;

export function AdminTabs() {
  const t = useTranslations("admin.tabs");
  const pathname = usePathname();
  return (
    <nav aria-label={t("label")} className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
      <ul className="flex gap-2">
        {TABS.map((tab) => {
          const active = "exact" in tab ? pathname === tab.href : pathname.startsWith(tab.href);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-full border px-4 text-sm whitespace-nowrap",
                  active ? "border-wl-inverse bg-wl-inverse text-wl-on-inverse" : "border-wl-border bg-wl-surface hover:border-wl-grey-300",
                )}
              >
                {t(tab.key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
