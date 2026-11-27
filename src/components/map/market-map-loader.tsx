"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

/** Leaflet needs `window`, so the marketplace map renders only in the browser. */
export const MarketMapLoader = dynamic(() => import("./market-map"), {
  ssr: false,
  loading: () => <Skeleton className="h-[65vh] min-h-96 rounded-2xl bg-wl-chrome-soft" />,
});
