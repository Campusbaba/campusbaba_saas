import { NextResponse } from "next/server";

const BD_MOBILE = /^(?:\+?88)?01[3-9]\d{8}$/;
const TYPES = new Set(["school", "college", "madrasa", "coaching", "english_medium"]);

/**
 * Callback requests from the landing page.
 *
 * TODO: forward to a real destination (CRM, email, or an endpoint on campusBaba_api).
 * Until then requests are only validated and written to the server log.
 */
export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const name = String(body.name ?? "").trim().slice(0, 100);
  const institution = String(body.institution ?? "").trim().slice(0, 150);
  const phone = String(body.phone ?? "").replace(/[\s-]/g, "");
  const type = String(body.type ?? "");

  if (!name || !institution || !BD_MOBILE.test(phone) || !TYPES.has(type)) {
    return NextResponse.json({ ok: false, error: "Please check the form fields" }, { status: 422 });
  }

  console.info("[contact] callback request", { name, institution, phone, type, at: new Date().toISOString() });
  return NextResponse.json({ ok: true });
}
