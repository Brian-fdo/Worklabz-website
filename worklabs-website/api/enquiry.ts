import type { VercelRequest, VercelResponse } from "@vercel/node";
import nodemailer from "nodemailer";
import { checkLimits, clientIp, refundRecipient } from "./_rate-limit.js";

/**
 * Somebody asked for an audit or a consultation. Tell us, and send them the
 * discovery form without anybody having to remember to.
 *
 * Two emails, deliberately sent by two different routes:
 *
 *   to us    through Resend, same as the discovery form. An internal
 *            notification; the From address only has to be deliverable.
 *
 *   to them  over SMTP as enquiry@worklabz.co.uk, because this one a
 *            customer reads. Resend refuses a From outside a verified
 *            domain and worklabz.co.uk is not one, so sending it that way
 *            would have meant a Worklabs reply arriving from zudaya.tech.
 *            The mailbox exists, is already authenticated by Zoho's SPF and
 *            DKIM, and a reply to it lands where a human looks.
 *
 * The customer's email is the one that must not fail quietly, so it is sent
 * first. If it fails we still notify ourselves and say so in that
 * notification, because the worst outcome is an enquiry nobody knows about.
 */

const TO_US = process.env.FORM_TO ?? "enquiry@worklabz.co.uk";
const FROM_US = process.env.FORM_FROM ?? "Worklabs Website <forms@zudaya.tech>";
const RESEND_KEY = process.env.RESEND_API_KEY;

const SMTP_USER = process.env.WORKLABZ_EMAIL;
const SMTP_PASS = process.env.WORKLABZ_EMAIL_PASSWORD;
const SMTP_HOST = process.env.WORKLABZ_SMTP_HOST ?? "smtp.zoho.eu";

const FORM_URL = "https://www.worklabz.co.uk/discovery";
const GREEN = "#2BB24C";

/**
 * Only our own pages may use this. It is unauthenticated and it sends mail to
 * an address the caller supplies, which without a check is a way to send
 * Worklabs-branded email to anybody. An Origin check is not real security —
 * it is trivially forged by anything that is not a browser — but it stops the
 * accidental and the lazy, and the honeypot below stops most of the rest.
 * Proper per-IP limiting belongs at the edge, not here.
 */
const ALLOWED = /^https:\/\/(www\.)?worklabz\.co\.uk$/;

const escape = (s: string) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const show = (v: unknown): string =>
  Array.isArray(v) ? v.join(", ") : v === undefined || v === null ? "" : String(v);

function replyHtml(firstName: string): string {
  return `<div style="font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.65;color:#15181D;max-width:580px">
    <p>Hi ${escape(firstName)},</p>
    <p>Thank you for getting in touch with Worklabs &mdash; your enquiry has reached us and a real
    person will come back to you shortly.</p>
    <p>While you wait, there is one thing that would help. We have a short form about how your
    business runs day to day. It is mostly tick boxes and takes about ten minutes.</p>
    <p style="margin:26px 0">
      <a href="${FORM_URL}" style="background:${GREEN};color:#0B0E11;text-decoration:none;font-weight:700;padding:14px 26px;border-radius:10px;display:inline-block">Fill in the short form</a>
    </p>
    <p>We send it before the first conversation for a simple reason. Without it we would spend that
    call asking you questions, and you would spend it explaining your own business back to us. With
    it, we read it beforehand and the call is about what we would actually do.</p>
    <p>Nothing on it is compulsory &mdash; skip anything that does not apply or that you would
    rather say out loud.</p>
    <p style="margin-top:24px">Best regards,</p>
    <p style="margin:0"><strong>Worklabs</strong></p>
    <p style="margin:0;color:#5A616E;font-size:13px">
      <a href="mailto:enquiry@worklabz.co.uk" style="color:${GREEN};text-decoration:none">enquiry@worklabz.co.uk</a>
      &nbsp;&middot;&nbsp;
      <a href="https://worklabz.co.uk" style="color:${GREEN};text-decoration:none">worklabz.co.uk</a>
    </p>
    <p style="margin-top:20px;color:#8A919B;font-size:12px">
      If this was not you, ignore this message and nothing further will be sent.
    </p>
  </div>`;
}

const replyText = (firstName: string) => `Hi ${firstName},

Thank you for getting in touch with Worklabs — your enquiry has reached us and a real person will come back to you shortly.

While you wait, there is one thing that would help. We have a short form about how your business runs day to day. It is mostly tick boxes and takes about ten minutes:

${FORM_URL}

We send it before the first conversation for a simple reason. Without it we would spend that call asking you questions, and you would spend it explaining your own business back to us. With it, we read it beforehand and the call is about what we would actually do.

Nothing on it is compulsory — skip anything that does not apply or that you would rather say out loud.

Best regards,
Worklabs
enquiry@worklabz.co.uk · worklabz.co.uk

If this was not you, ignore this message and nothing further will be sent.
`;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const origin = String(req.headers.origin ?? req.headers.referer ?? "");
  if (origin && !ALLOWED.test(new URL(origin).origin)) {
    return res.status(403).json({ error: "Not allowed from there." });
  }

  const body = (typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body) ?? {};

  // Honeypot: invisible to people, irresistible to bots. Answer 200 so the
  // bot believes it worked and does not come back.
  if (typeof body.website2 === "string" && body.website2.trim() !== "") {
    return res.status(200).json({ ok: true });
  }

  const name = show(body.name).trim();
  const email = show(body.email).trim();
  const source = show(body.source).trim() || "Worklabz website";
  if (!name || !email) return res.status(400).json({ error: "Name and email are needed." });
  if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)) {
    return res.status(400).json({ error: "That email address does not look right." });
  }

  // Checked after validation so a malformed request cannot burn somebody
  // else's allowance, and keyed on the recipient because this endpoint will
  // email whoever the caller names.
  const verdict = checkLimits({
    ip: clientIp(req.headers as Record<string, string | string[] | undefined>),
    recipient: email,
    scope: "enquiry",
  });
  if (!verdict.ok) {
    res.setHeader("Retry-After", String(verdict.retryAfter));
    return res.status(429).json({ error: `Please try again shortly — ${verdict.reason}.` });
  }

  const firstName = name.split(/\s+/)[0];
  let replySent = false;
  let replyProblem = "";

  // The customer's email first — it is the one that must not fail unnoticed.
  if (SMTP_USER && SMTP_PASS) {
    try {
      const transport = nodemailer.createTransport({
        host: SMTP_HOST,
        port: 465,
        secure: true,
        auth: { user: SMTP_USER, pass: SMTP_PASS },
      });
      await transport.sendMail({
        from: `Worklabs <${SMTP_USER}>`,
        to: email,
        subject: "Thanks for getting in touch — one short form",
        text: replyText(firstName),
        html: replyHtml(firstName),
      });
      replySent = true;
    } catch (err) {
      replyProblem = err instanceof Error ? err.message : String(err);
      console.error("Auto-reply failed", err);
      // Nothing reached them, so it should not count against their allowance
      // — otherwise three failures lock a real customer out of being helped.
      refundRecipient(email);
    }
  } else {
    replyProblem = "WORKLABZ_EMAIL / WORKLABZ_EMAIL_PASSWORD are not configured.";
    console.error(replyProblem);
    refundRecipient(email);
  }

  // Then tell ourselves, including whether the reply went.
  if (RESEND_KEY) {
    const rows = Object.entries(body)
      .filter(([k]) => k !== "website2")
      .map(
        ([k, v]) =>
          `<tr><td style="padding:6px 12px 6px 0;color:#5A616E;font-size:13px;vertical-align:top">${escape(k)}</td><td style="padding:6px 0;font-size:14px">${escape(show(v)) || "<em style='color:#A6ADB6'>empty</em>"}</td></tr>`,
      )
      .join("");

    const banner = replySent
      ? `<p style="color:${GREEN};font-size:13px;margin:0 0 12px">The discovery form was sent to them automatically.</p>`
      : `<p style="color:#C0392B;font-size:13px;margin:0 0 12px"><strong>The automatic reply did NOT go out.</strong> ${escape(replyProblem)}<br>Send them ${FORM_URL} by hand.</p>`;

    try {
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${RESEND_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: FROM_US,
          to: [TO_US],
          reply_to: email,
          subject: `${source} — ${name}${body.company ? ` (${show(body.company)})` : ""}`,
          html: `<div style="font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:620px">
            <div style="background:#141A1E;color:#fff;padding:16px 20px;border-radius:10px 10px 0 0">
              <div style="font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:${GREEN};font-weight:700">${escape(source)}</div>
              <div style="font-size:19px;font-weight:600;margin-top:3px">${escape(name)}</div>
              <div style="font-size:14px;color:#B8BFC7">${escape(email)}</div>
            </div>
            <div style="border:1px solid #E3E7EC;border-top:0;border-radius:0 0 10px 10px;padding:16px 20px">
              ${banner}
              <table style="width:100%;border-collapse:collapse">${rows}</table>
            </div>
          </div>`,
          text:
            `${source}\n${name} <${email}>\n` +
            (replySent ? "Discovery form sent automatically.\n" : `AUTO-REPLY FAILED: ${replyProblem}\n`) +
            "\n" +
            Object.entries(body)
              .filter(([k]) => k !== "website2")
              .map(([k, v]) => `  ${k}: ${show(v) || "(empty)"}`)
              .join("\n"),
        }),
      });
    } catch (err) {
      console.error("Internal notification failed", err);
    }
  }

  // The visitor is told it worked as long as we have their details, because
  // from their side it did. Our delivery problems are ours.
  return res.status(200).json({ ok: true, discoverySent: replySent });
}
