import { PdfPort } from "../../ports";
import { htmlToTextLines } from "../../shared/html";

type PdfFormat = "A4" | "THERMAL_80MM" | "THERMAL_58MM" | "ID_CARD";

/** Page sizes in PostScript points (1/72 inch). */
const PAGE_SIZES: Record<PdfFormat, [number, number]> = {
  A4: [595.28, 841.89],
  THERMAL_80MM: [226.77, 841.89],
  THERMAL_58MM: [164.41, 841.89],
  ID_CARD: [242.65, 153.07],
};

function pdfEscape(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

/** WinAnsi-safe text for the standard Helvetica font (non-Latin glyphs need the Gotenberg driver). */
function toWinAnsi(s: string): string {
  return s.replace(/[^\x20-\x7e -ÿ]/g, "?");
}

function wrap(line: string, maxChars: number): string[] {
  if (line.length <= maxChars) return [line];
  const out: string[] = [];
  let rest = line;
  while (rest.length > maxChars) {
    let cut = rest.lastIndexOf(" ", maxChars);
    if (cut <= 0) cut = maxChars;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  if (rest) out.push(rest);
  return out;
}

/**
 * BasicPdfAdapter: dependency-free, standards-compliant PDF 1.4 (xref table, Helvetica, multi-page).
 * Renders the document text faithfully for Latin scripts; Bangla glyphs require PDF_DRIVER=gotenberg.
 */
export class BasicPdfAdapter implements PdfPort {
  readonly driverName = "basic";

  async renderHtmlToPdf(html: string, opts?: { format?: PdfFormat; landscape?: boolean }): Promise<Buffer> {
    let [w, h] = PAGE_SIZES[opts?.format || "A4"];
    if (opts?.landscape) [w, h] = [h, w];
    const margin = opts?.format === "ID_CARD" ? 12 : 36;
    const fontSize = opts?.format === "A4" || !opts?.format ? 10 : 8;
    const leading = fontSize * 1.4;
    const maxChars = Math.max(10, Math.floor((w - margin * 2) / (fontSize * 0.5)));
    const linesPerPage = Math.max(1, Math.floor((h - margin * 2) / leading));

    const lines = htmlToTextLines(html).flatMap((l) => wrap(toWinAnsi(l), maxChars));
    const pages: string[][] = [];
    for (let i = 0; i < Math.max(lines.length, 1); i += linesPerPage) pages.push(lines.slice(i, i + linesPerPage));

    const objects: string[] = [];
    const add = (body: string) => {
      objects.push(body);
      return objects.length;
    };
    const catalogId = add(""); // placeholder, filled later
    const pagesId = add("");
    const fontId = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    const pageIds: number[] = [];
    for (const pageLines of pages) {
      const content =
        `BT /F1 ${fontSize} Tf ${leading.toFixed(2)} TL ${margin} ${(h - margin - fontSize).toFixed(2)} Td\n` +
        pageLines.map((l) => `(${pdfEscape(l)}) Tj T*`).join("\n") +
        "\nET";
      const contentId = add(`<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`);
      pageIds.push(
        add(
          `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${w.toFixed(2)} ${h.toFixed(2)}] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`
        )
      );
    }
    objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

    let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
    const offsets: number[] = [];
    objects.forEach((body, i) => {
      offsets.push(Buffer.byteLength(out, "latin1"));
      out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    });
    const xrefAt = Buffer.byteLength(out, "latin1");
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    out += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
    out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R /Info << /Producer (CampusBaba) >> >>\nstartxref\n${xrefAt}\n%%EOF\n`;
    return Buffer.from(out, "latin1");
  }
}

/**
 * GotenbergPdfAdapter: headless Chromium via Gotenberg (https://gotenberg.dev). Full HTML/CSS with
 * proper Bangla shaping (install Noto Sans Bengali in the Gotenberg image). Remote resources are not
 * loaded: callers must inline assets, and the HTML is rendered without network access.
 */
export class GotenbergPdfAdapter implements PdfPort {
  readonly driverName = "gotenberg";

  constructor(private readonly baseUrl: string, private readonly fetchImpl: typeof fetch = (globalThis as any).fetch) {}

  async renderHtmlToPdf(html: string, opts?: { format?: PdfFormat; landscape?: boolean }): Promise<Buffer> {
    const [wPt, hPt] = PAGE_SIZES[opts?.format || "A4"];
    const form = new FormData();
    form.append("files", new Blob([html], { type: "text/html" }), "index.html");
    form.append("paperWidth", String(wPt / 72));
    form.append("paperHeight", String(hPt / 72));
    form.append("landscape", String(!!opts?.landscape));
    form.append("printBackground", "true");
    form.append("skipNetworkIdleEvent", "true");
    const res = await this.fetchImpl(`${this.baseUrl.replace(/\/$/, "")}/forms/chromium/convert/html`, {
      method: "POST",
      body: form as any,
    });
    if (!res.ok) throw new Error(`Gotenberg render failed (${res.status})`);
    return Buffer.from(await res.arrayBuffer());
  }
}

export function createPdfAdapter(driver: string, gotenbergUrl: string): PdfPort {
  return driver === "gotenberg" ? new GotenbergPdfAdapter(gotenbergUrl) : new BasicPdfAdapter();
}
