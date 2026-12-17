import http from "http";

export interface TestResult {
  suite: string;
  name: string;
  passed: boolean;
  error?: string;
}

export class TestSuite {
  readonly results: TestResult[] = [];

  async run(suite: string, name: string, fn: () => Promise<void> | void) {
    try {
      await fn();
      this.results.push({ suite, name, passed: true });
      console.log(`  ✅ [${suite}] ${name}`);
    } catch (err: any) {
      this.results.push({ suite, name, passed: false, error: err?.stack || String(err) });
      console.error(`  ❌ [${suite}] ${name}: ${err?.message || err}`);
      if (process.env.TEST_VERBOSE) console.error(err?.stack);
    }
  }

  summary(): { passed: number; failed: number } {
    const passed = this.results.filter((r) => r.passed).length;
    return { passed, failed: this.results.length - passed };
  }
}

export interface HttpResult {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: any;
  raw: Buffer;
}

export function httpRequest(
  port: number,
  opts: { method: string; path: string; headers?: Record<string, string>; body?: unknown; rawBody?: string }
): Promise<HttpResult> {
  return new Promise((resolve, reject) => {
    const payload = opts.rawBody ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined);
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        method: opts.method,
        path: opts.path,
        headers: {
          "Content-Type": "application/json",
          ...(payload ? { "Content-Length": String(Buffer.byteLength(payload)) } : {}),
          ...(opts.headers || {}),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const raw = Buffer.concat(chunks);
          let body: any = raw.toString("utf8");
          try {
            body = JSON.parse(body);
          } catch {
            /* keep text */
          }
          resolve({ status: res.statusCode || 500, headers: res.headers, body, raw });
        });
      }
    );
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}
