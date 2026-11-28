/**
 * Message namespaces that code running in the browser reads. Only these are
 * sent to the client; everything else (notification texts, receipts, admin
 * pages rendered on the server, …) stays on the server, which keeps the
 * Bangla catalogue out of every page's HTML.
 *
 * tests/client-namespaces.test.ts derives the real set from the code
 * ("use client" modules and everything they import) and fails if a namespace
 * is missing here, so this list cannot silently go stale.
 */
export const CLIENT_NAMESPACES = [
  "admin",
  "auth",
  "common",
  "dashboard",
  "errors",
  "exchange",
  "formErrors",
  "impact",
  "interests",
  "listing",
  "listingForm",
  "market",
  "mockGateway",
  "myListings",
  "nav",
  "notifications",
  "offerTypes",
  "quantity",
  "report",
  "roleDescriptions",
  "roles",
  "settings",
  "streams",
  "userMenu",
  "validation",
  "verificationStatus",
] as const;
