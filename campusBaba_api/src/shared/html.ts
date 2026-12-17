/** Escapes text for safe interpolation into HTML (documents, emails, PDFs). */
export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Converts simple document HTML into readable plain-text lines (used by the basic PDF renderer). */
export function htmlToTextLines(html: string): string[] {
  const text = String(html || "")
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, "")
    .replace(/<\/(td|th)>/gi, "\t")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|h[1-6]|li|table|section|header|footer)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
  return text
    .split("\n")
    .map((l) => l.replace(/\t+$/g, "").replace(/\t/g, "    ").replace(/[  ]+/g, " ").trim())
    .filter((l, i, arr) => l.length > 0 || (i > 0 && arr[i - 1].length > 0));
}

/**
 * Sanitises admin-authored document templates before storing them. Templates are rendered to PDF
 * (possibly by a headless browser) and previewed in the admin UI, so we drop active content and any
 * reference to a remote resource (prevents stored XSS and SSRF from the PDF renderer).
 * Images must be embedded as data: URIs.
 */
export function sanitizeTemplateHtml(html: string): string {
  return String(html || "")
    .replace(/<(script|style|iframe|object|embed|frame|frameset|applet|base|form|svg|math)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<(script|iframe|object|embed|frame|link|meta|base|form|input|button|svg|math)\b[^>]*\/?>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s+(src|href|srcset|background|poster|action|formaction|xlink:href)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, (m, attr, val) => {
      const v = String(val).replace(/^["']|["']$/g, "").trim().toLowerCase();
      return attr.toLowerCase() === "src" && v.startsWith("data:image/") ? m : "";
    })
    .replace(/url\s*\(\s*(['"]?)(?!data:image\/)[^)]*\1\s*\)/gi, "none")
    .replace(/@import[^;]*;?/gi, "");
}

/** Replaces {{placeholder}} tokens with HTML-escaped values; unknown tokens become empty. */
export function renderTemplate(template: string, values: Record<string, unknown>): string {
  return String(template || "").replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_m, key) => escapeHtml(values[key] ?? ""));
}
