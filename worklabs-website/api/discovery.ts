import type { VercelRequest, VercelResponse } from "@vercel/node";
import { checkLimits, clientIp } from "./_rate-limit.js";

/**
 * Receives the discovery form and emails it to the enquiry mailbox.
 *
 * Built instead of a Google Form so the thing a prospective customer fills in
 * sits on Worklabs' own domain, carries Worklabs' own branding, and does not
 * put a Google sign-in page between somebody and a first conversation.
 *
 * Three decisions worth knowing:
 *
 * Reply-To is set to whoever filled the form, so replying from the enquiry
 * mailbox goes to the customer rather than to us. The From address stays on a
 * verified sending domain because the provider rejects anything else.
 *
 * Nothing is stored. The form holds a stranger's name, email and an account
 * of their business problems, and a database of that is a thing to secure, a
 * thing to delete on request and a thing to declare. An email to one mailbox
 * is none of those, and the mailbox already exists.
 *
 * Every answer is echoed back in the email, including ones left blank, so the
 * shape of what somebody chose not to answer survives. A form that silently
 * drops empty fields hides the most interesting thing about a reply.
 */

const TO = process.env.FORM_TO ?? "enquiry@worklabz.co.uk";
const FROM = process.env.FORM_FROM ?? "Worklabs Website <forms@zudaya.tech>";
const KEY = process.env.RESEND_API_KEY;

/** Field order and labels, so the email reads like the form rather than JSON. */
const SECTIONS: { title: string; fields: [string, string][] }[] = [
  {
    title: "You and the business",
    fields: [
      ["name", "Name and role"],
      ["company", "Business and website"],
      ["sector", "What they do"],
      ["teamSize", "Team size"],
      ["portfolio", "Properties at a time"],
      ["areas", "Areas covered"],
      ["normalDay", "A normal working day"],
    ],
  },
  {
    title: "How enquiries reach them",
    fields: [
      ["leadSources", "Enquiry sources"],
      ["responseTime", "Usual reply time"],
      ["afterHours", "Out of hours"],
      ["volume", "Enquiries a week"],
    ],
  },
  {
    title: "Systems",
    fields: [
      ["systems", "What they use"],
      ["systemNames", "Named software"],
      ["integration", "Do systems talk"],
    ],
  },
  {
    title: "Where the time goes",
    fields: [
      ["timeSinks", "Biggest time sinks"],
      ["worstOne", "The single worst"],
      ["badWeek", "A recent bad week"],
      ["hours", "Hours a week"],
    ],
  },
  {
    title: "What it costs",
    fields: [
      ["lostBusiness", "Lost business"],
      ["lostExample", "Example"],
      ["puttingOff", "Being put off"],
      ["growthBlocker", "What blocks growth"],
    ],
  },
  {
    title: "Already tried",
    fields: [
      ["tried", "Tried anything"],
      ["triedWhat", "What, and why it stopped"],
    ],
  },
  {
    title: "What good looks like",
    fields: [
      ["takeAway", "One job to remove"],
      ["priorities", "Priorities"],
      ["ninetyDays", "Ninety days"],
      ["goodWeek", "How a good week is judged"],
      ["notAutomate", "What must stay human"],
    ],
  },
  {
    title: "Practical",
    fields: [
      ["timeline", "Timeline"],
      ["budget", "Budget range"],
      ["decisionMakers", "Others involved"],
      ["contact", "Best way to reach them"],
    ],
  },
  { title: "Anything else", fields: [["anythingElse", "Anything else"]] },
];

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function present(value: unknown): string {
  if (Array.isArray(value)) return value.length ? value.join(", ") : "";
  if (value === undefined || value === null) return "";
  return String(value);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!KEY) {
    // Loud on our side, vague to the sender — they cannot fix our config and
    // should not be told about it.
    console.error("RESEND_API_KEY is not set; the discovery form cannot send.");
    return res.status(500).json({ error: "The form is not available right now." });
  }

  const body = (typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body) ?? {};

  // A honeypot. Real people never fill a field they cannot see; bots fill
  // everything. Answer 200 so the bot believes it worked and does not retry.
  if (typeof body.website2 === "string" && body.website2.trim() !== "") {
    return res.status(200).json({ ok: true });
  }

  const name = present(body.name).trim();
  const email = present(body.email).trim();
  if (!name || !email) return res.status(400).json({ error: "Name and email are needed." });
  if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)) {
    return res.status(400).json({ error: "That email address does not look right." });
  }

  // This one only ever writes to our own enquiry mailbox, so it cannot be
  // used to mail-bomb a stranger — no recipient limit is needed. What it can
  // be used for is flooding us and burning the sending quota, which the IP
  // and global limits cover.
  const verdict = checkLimits({
    ip: clientIp(req.headers as Record<string, string | string[] | undefined>),
    scope: "discovery",
  });
  if (!verdict.ok) {
    res.setHeader("Retry-After", String(verdict.retryAfter));
    return res.status(429).json({ error: `Please try again shortly — ${verdict.reason}.` });
  }

  const answered = SECTIONS.flatMap((s) => s.fields).filter(([k]) => present(body[k]).trim()).length;
  const total = SECTIONS.flatMap((s) => s.fields).length;

  const html = `<div style="font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#15181D;max-width:640px">
    <div style="background:#141A1E;color:#fff;padding:18px 22px;border-radius:10px 10px 0 0">
      <div style="font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#2BB24C;font-weight:700">Discovery form</div>
      <div style="font-size:20px;font-weight:600;margin-top:4px">${escape(name)}</div>
      <div style="font-size:14px;color:#B8BFC7;margin-top:2px">${escape(email)}</div>
    </div>
    <div style="border:1px solid #E3E7EC;border-top:0;border-radius:0 0 10px 10px;padding:4px 22px 18px">
      <p style="color:#5A616E;font-size:13px">Answered ${answered} of ${total} questions. Reply to this email to reach them directly.</p>
      ${SECTIONS.map((section) => {
        const rows = section.fields
          .map(([key, label]) => {
            const value = present(body[key]).trim();
            return `<tr>
              <td style="padding:7px 12px 7px 0;color:#5A616E;font-size:13px;vertical-align:top;width:40%">${escape(label)}</td>
              <td style="padding:7px 0;vertical-align:top;${value ? "" : "color:#A6ADB6;font-style:italic"}">${value ? escape(value).replace(/\n/g, "<br>") : "not answered"}</td>
            </tr>`;
          })
          .join("");
        return `<h3 style="font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:#2BB24C;margin:22px 0 2px">${escape(section.title)}</h3>
          <table style="width:100%;border-collapse:collapse;font-size:14px">${rows}</table>`;
      }).join("")}
    </div>
  </div>`;

  const text = SECTIONS.map(
    (s) =>
      `${s.title.toUpperCase()}\n` +
      s.fields
        .map(([k, l]) => `  ${l}: ${present(body[k]).trim() || "(not answered)"}`)
        .join("\n"),
  ).join("\n\n");

  try {
    const send = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: FROM,
        to: [TO],
        reply_to: email,
        subject: `Discovery form — ${name}${body.company ? ` (${present(body.company)})` : ""}`,
        html,
        text: `From ${name} <${email}>\nAnswered ${answered} of ${total}.\n\n${text}`,
      }),
    });

    if (!send.ok) {
      console.error(`Resend refused: ${send.status} ${(await send.text()).slice(0, 300)}`);
      return res.status(502).json({ error: "We could not send that just now. Please try again." });
    }
  } catch (err) {
    console.error("Discovery form send failed", err);
    return res.status(502).json({ error: "We could not send that just now. Please try again." });
  }

  return res.status(200).json({ ok: true });
}
