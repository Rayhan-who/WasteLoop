/**
 * The current time for server-rendered pages. Server Components render once
 * per request, so reading the clock there is safe; keeping the call here
 * documents that, and lets tests substitute a fixed time later.
 */
export function requestTime(): number {
  return Date.now();
}
