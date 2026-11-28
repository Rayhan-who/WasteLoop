import "server-only";
import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { serverEnv } from "@/lib/env.server";

/**
 * Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. Anything else gets
 * 401, so the jobs cannot be triggered by visitors.
 */
export function isAuthorizedCron(request: NextRequest): boolean {
  const header = request.headers.get("authorization") ?? "";
  let secret: string;
  try {
    secret = serverEnv.cronSecret;
  } catch {
    return false;
  }
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
