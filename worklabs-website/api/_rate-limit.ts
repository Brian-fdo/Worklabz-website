/**
 * Rate limiting for the two endpoints that send email.
 *
 * Both are unauthenticated and both send mail to an address the caller
 * supplies, which without a limit is a way to send Worklabs-branded email to
 * anybody, repeatedly, and burn the domain's sending reputation doing it.
 *
 * WHAT THIS IS, HONESTLY. The counters live in the function instance's
 * memory. Vercel reuses a warm instance for many requests, so a flood from
 * one source mostly lands on a small number of instances and mostly gets
 * caught — but a determined attacker spreading requests slowly, or getting
 * unlucky instances, can get past it. It is a speed bump, not a wall.
 *
 * The wall is a shared counter, which needs a store the functions share.
 * Vercel's own edge rate limiting is not available on this plan — the
 * firewall config endpoint returns 404 for both projects — and the obvious
 * alternative, a Redis from the marketplace, means creating an account,
 * which is Brian's to do. When there is one, replace `hits` below with a
 * counter in it and everything else here stays as it is.
 *
 * Three different limits, because they stop three different things:
 *
 *   per IP         one source hammering the endpoint
 *   per recipient  somebody using us to mail-bomb one victim. This is the
 *                  one that matters most: the others cost us money and
 *                  nuisance, this one costs somebody else their inbox and
 *                  costs us the domain's reputation.
 *   global         everything at once, including a distributed flood that
 *                  slips past the first two. Deliberately generous enough
 *                  that real traffic will never reach it.
 */

type Window = { count: number; resetAt: number };

const hits = new Map<string, Window>();

/** Keep the map from growing without bound on a long-lived instance. */
function sweep(now: number) {
  if (hits.size < 500) return;
  for (const [key, window] of hits) if (window.resetAt <= now) hits.delete(key);
}

function take(key: string, limit: number, windowMs: number, now: number): boolean {
  const existing = hits.get(key);
  if (!existing || existing.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (existing.count >= limit) return false;
  existing.count += 1;
  return true;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export type Verdict = { ok: true } | { ok: false; reason: string; retryAfter: number };

/**
 * `ip` comes from x-forwarded-for, which the caller can set but Vercel
 * overwrites with the real client address at the edge, so the first entry is
 * trustworthy here in a way it would not be behind an arbitrary proxy.
 */
export function clientIp(headers: Record<string, string | string[] | undefined>): string {
  const forwarded = headers["x-forwarded-for"];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  return (raw ?? "unknown").split(",")[0].trim();
}

export function checkLimits(params: { ip: string; recipient?: string; scope: string }): Verdict {
  const now = Date.now();
  sweep(now);

  // One address can be written to three times an hour. A real person filling
  // a form twice is plausible; six times is not, and the cost of being wrong
  // here falls on a stranger's inbox.
  if (params.recipient) {
    const key = `to:${params.recipient.toLowerCase()}`;
    if (!take(key, 3, HOUR, now)) {
      return { ok: false, reason: "too many messages to that address", retryAfter: 3600 };
    }
  }

  // A burst from one source: five a minute, twenty an hour.
  if (!take(`ip:${params.ip}:m`, 5, MINUTE, now)) {
    return { ok: false, reason: "too many requests", retryAfter: 60 };
  }
  if (!take(`ip:${params.ip}:h`, 20, HOUR, now)) {
    return { ok: false, reason: "too many requests", retryAfter: 3600 };
  }

  // Everything, everywhere. Generous: real traffic on this site is a handful
  // of forms a day, so a hundred an hour is already far beyond normal and
  // anything reaching it is worth stopping even if it looks legitimate.
  if (!take(`all:${params.scope}`, 100, HOUR, now)) {
    return { ok: false, reason: "this form is temporarily unavailable", retryAfter: 900 };
  }

  return { ok: true };
}

/** Undo a recipient's count when nothing was actually sent to them. */
export function refundRecipient(recipient: string) {
  const entry = hits.get(`to:${recipient.toLowerCase()}`);
  if (entry && entry.count > 0) entry.count -= 1;
}
