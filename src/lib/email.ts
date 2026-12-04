import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { log } from "./logger";

/*
 * Outgoing email over SMTP, so any provider works (Resend, Postmark, SES, Gmail with an app
 * password, ...). Configure with SMTP_URL, e.g. smtps://user:password@smtp.example.com:465,
 * and EMAIL_FROM, e.g. "Card.io <no-reply@example.com>". Both are server-side secrets.
 *
 * Without SMTP_URL in development, messages are written to the server log instead so links can
 * be followed locally. In production nothing is sent and the send reports failure.
 */

export type Email = { to: string; subject: string; text: string };

let transport: Transporter | null = null;

export function emailConfigured() {
  return !!process.env.SMTP_URL && !!process.env.EMAIL_FROM;
}

/** Absolute base URL for links in emails. Never taken from request headers (they can be forged). */
export function appUrl() {
  const url = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (url) return url;
  if (process.env.NODE_ENV !== "production") return `http://localhost:${process.env.PORT || 3000}`;
  throw new Error("APP_URL is not set");
}

/** Sends one email. Returns false (and logs why) instead of throwing. */
export async function sendEmail(msg: Email): Promise<boolean> {
  if (!emailConfigured()) {
    if (process.env.NODE_ENV !== "production") {
      // Development only: the structured log never carries addresses or message bodies.
      console.info(`\n[dev email] To: ${msg.to}\nSubject: ${msg.subject}\n\n${msg.text}\n`);
      return true;
    }
    log.error("email.not_configured", { subject: msg.subject });
    return false;
  }
  try {
    transport ??= nodemailer.createTransport(process.env.SMTP_URL);
    await transport.sendMail({ from: process.env.EMAIL_FROM, to: msg.to, subject: msg.subject, text: msg.text });
    log.info("email.sent", { subject: msg.subject });
    return true;
  } catch (e) {
    // The SMTP error can contain the server's reply but never the password; log the code only.
    const err = e as { code?: string; responseCode?: number };
    log.error("email.send_failed", { subject: msg.subject, code: err.code, responseCode: err.responseCode });
    return false;
  }
}
