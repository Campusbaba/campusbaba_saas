import { EmailPort } from "../../ports";

/** Resend (https://resend.com) transactional email. */
export class ResendEmailAdapter implements EmailPort {
  readonly driverName = "resend";

  constructor(
    private readonly apiKey: string,
    private readonly defaultFrom: string,
    private readonly fetchImpl: typeof fetch = (globalThis as any).fetch
  ) {
    if (!apiKey) throw new Error("RESEND_API_KEY is required for EMAIL_DRIVER=resend");
  }

  async sendEmail(input: { to: string | string[]; subject: string; html: string; text?: string; from?: string }) {
    const res = await this.fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: input.from || this.defaultFrom,
        to: Array.isArray(input.to) ? input.to : [input.to],
        subject: input.subject,
        html: input.html,
        text: input.text,
      }),
    });
    const body: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Resend send failed (${res.status}) ${body?.message || ""}`.trim());
    return { messageId: String(body.id || "") };
  }
}
