import fs from "fs";
import path from "path";

/**
 * CI Gate: every HTTP route must declare its authorization.
 *
 * - Tenant routes: each `router.<verb>(...)` must include `authorize(...)` (tenant RBAC).
 * - Platform routes (superAdminRoutes): each route after the auth wall must include `can(...)`.
 * - Intentionally public / self-service routes are listed explicitly below; anything new must
 *   either declare a permission or be added here in code review.
 * - Tenant routers must be mounted behind `authenticate` (in routes/index.ts or via router.use).
 */
const ROUTES_DIR = path.resolve(__dirname, "../src/routes");

const PUBLIC_ALLOWLIST: Record<string, string[]> = {
  "publicRoutes.ts": ["GET /plans", "GET /tenant/:slug", "GET /check-subdomain/:slug", "POST /signup/send-otp", "POST /signup", "GET /admissions/:slug", "POST /admissions/:slug", "GET /verify/:token", "GET /payments/:gateway/callback", "POST /payments/:gateway/callback", "POST /payments/:gateway/ipn"],
  "authRoutes.ts": [
    "POST /login",
    "POST /register",
    "POST /forgot-password",
    "POST /reset-password",
    "POST /refresh",
    "POST /logout",
    // self-service on the caller's own account (token verified inside the controller)
    "GET /me",
    "POST /change-password",
    "PUT /credentials",
  ],
  "superAdminRoutes.ts": [
    "POST /login",
    "GET /plans",
    // own account, reachable from restricted sessions (requireSuperAdmin still applies)
    "POST /logout",
    "GET /me",
    "POST /me/password",
    "POST /mfa/enroll",
    "POST /mfa/verify",
    "POST /mfa/disable",
  ],
  // Caller's own permissions/feature flags (admin-only fields are filtered in the controller).
  "governanceRoutes.ts": ["GET /my-config"],
};

const AUTHENTICATED_ELSEWHERE = new Set(["bdModulesRoutes.ts", "governanceRoutes.ts"]);

export interface RouteAuthzReport {
  passed: boolean;
  checkedRoutes: number;
  violations: string[];
}

/** Names of every Express router declared in a file (`const x = Router()` / `express.Router()`). */
function routerNames(src: string): string[] {
  const names = new Set(["router"]);
  for (const m of src.matchAll(/(?:const|let)\s+(\w+)\s*(?::\s*Router)?\s*=\s*(?:express\.)?Router\(/g)) names.add(m[1]);
  return Array.from(names);
}

function extractRoutes(src: string): Array<{ verb: string; path: string; text: string; line: number }> {
  const out: Array<{ verb: string; path: string; text: string; line: number }> = [];
  const re = new RegExp(`\\b(?:${routerNames(src).join("|")})\\.(get|post|put|patch|delete)\\(\\s*(["'\`])([^"'\`]+)\\2`, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    // statement text up to the closing ");" at depth 0
    let depth = 0;
    let i = m.index + m[0].indexOf("(") - 1;
    for (; i < src.length; i++) {
      const ch = src[i];
      if (ch === "(") depth++;
      else if (ch === ")") {
        depth--;
        if (depth === 0) break;
      }
    }
    out.push({
      verb: m[1].toUpperCase(),
      path: m[3],
      text: src.slice(m.index, i + 1),
      line: src.slice(0, m.index).split("\n").length,
    });
  }
  return out;
}

export function checkRouteAuthorization(): RouteAuthzReport {
  const violations: string[] = [];
  let checked = 0;
  const files = fs.readdirSync(ROUTES_DIR).filter((f) => f.endsWith(".ts") && f !== "index.ts");
  const indexSrc = fs.readFileSync(path.join(ROUTES_DIR, "index.ts"), "utf8");

  for (const file of files) {
    const src = fs.readFileSync(path.join(ROUTES_DIR, file), "utf8");
    const allow = new Set(PUBLIC_ALLOWLIST[file] || []);
    const isPlatform = file === "superAdminRoutes.ts";
    const guard = isPlatform ? /\bcan\(/ : /\bauthorize\(/;

    for (const r of extractRoutes(src)) {
      checked++;
      const key = `${r.verb} ${r.path}`;
      if (allow.has(key)) continue;
      if (!guard.test(r.text)) {
        violations.push(`${file}:${r.line} ${key} has no ${isPlatform ? "can(PLATFORM_PERMISSION)" : "authorize(PERMISSION)"}`);
      }
    }

    // crud(router, "/path", { read: P.X, write: P.Y, ... }) mounts five routes; both permissions are mandatory.
    const crudRe = new RegExp(`\\bcrud\\(\\s*(?:${routerNames(src).join("|")})\\s*,\\s*(["'\`])([^"'\`]+)\\1\\s*,\\s*\\{`, "g");
    for (const m of src.matchAll(crudRe)) {
      checked += 5;
      const body = src.slice(m.index!, m.index! + 4000);
      const line = src.slice(0, m.index!).split("\n").length;
      if (!/\bread:\s*P(ERMISSIONS)?\.\w+/.test(body) || !/\bwrite:\s*P(ERMISSIONS)?\.\w+/.test(body)) {
        violations.push(`${file}:${line} crud ${m[2]} must declare read: and write: permissions`);
      }
    }

    // Mounting: tenant routers must be behind authenticate.
    if (!isPlatform && file !== "publicRoutes.ts" && file !== "authRoutes.ts") {
      const importName = (indexSrc.match(new RegExp(`import\\s+(\\w+)\\s+from\\s+"\\./${file.replace(/\.ts$/, "")}"`)) || [])[1];
      const mounts = Array.from(indexSrc.matchAll(/router\.use\(([\s\S]*?)\);/g)).map((m) => m[1]);
      const mountedWithAuth =
        !!importName && mounts.some((m) => new RegExp(`\\b${importName}\\b`).test(m) && /\bauthenticate\b/.test(m));
      const selfAuth = AUTHENTICATED_ELSEWHERE.has(file) && /router\.use\(\s*authenticate\s*\)/.test(src);
      if (!mountedWithAuth && !selfAuth) violations.push(`${file} is not mounted behind authenticate`);
    }
    if (isPlatform && !/router\.use\([\s\S]*?requireSuperAdmin[\s\S]*?\);/.test(src)) {
      violations.push(`${file} does not install requireSuperAdmin`);
    }
  }
  return { passed: violations.length === 0, checkedRoutes: checked, violations };
}

if (require.main === module) {
  const r = checkRouteAuthorization();
  if (!r.passed) {
    console.error(`❌ Route authorization check failed (${r.violations.length}):`);
    for (const v of r.violations) console.error(`  - ${v}`);
    process.exit(1);
  }
  console.log(`✅ Route authorization check passed: ${r.checkedRoutes} routes declare a permission or are explicitly public.`);
}
