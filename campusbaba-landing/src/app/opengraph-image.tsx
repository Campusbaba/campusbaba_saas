import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// Social share card (Facebook, WhatsApp, LinkedIn, X) built from the brand logo.
export const alt = "campusbaba — Run your whole institution from one screen";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpengraphImage() {
  const logo = await readFile(join(process.cwd(), "public/brand/campusbaba-logo-white.png"));
  const logoSrc = `data:image/png;base64,${logo.toString("base64")}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          color: "white",
          background: "radial-gradient(circle at 85% 10%, #3b82f6 0%, transparent 45%), radial-gradient(circle at 0% 100%, #1e3a8a 0%, transparent 55%), #0f172a",
        }}
      >
        {/* logo canvas is 2032×560 with 80px padding; show it at 0.36 scale */}
        <img src={logoSrc} width={731} height={202} style={{ marginLeft: -29, marginTop: -29 }} alt="" />
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: 68, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2, maxWidth: 980 }}>
            Run your whole institution from one screen.
          </div>
          <div style={{ fontSize: 30, color: "#bfdbfe" }}>Attendance · bKash &amp; Nagad fees · Exams · Results · Parent SMS</div>
        </div>
      </div>
    ),
    size,
  );
}
