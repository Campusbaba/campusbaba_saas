import "./setup-env";
import { TestSuite } from "./harness";
import { runPersistenceTests } from "./persistence.pglite.test";
import { runSecurityTests } from "./security.test";
import { runModuleTests } from "./modules.test";
import { runDemoTests } from "./demo.test";

async function main() {
  const t = new TestSuite();
  console.log("=================================================================");
  console.log("🚀 CampusBaba — Phase 0/1/2 test suites (persistence, security, modules)");
  console.log("=================================================================");
  const only = process.argv[2];
  const suites: Array<[string, (t: TestSuite) => Promise<void>]> = [
    ["persistence", runPersistenceTests],
    ["security", runSecurityTests],
    ["modules", runModuleTests],
    ["demo", runDemoTests],
  ];
  for (const [name, fn] of suites) {
    if (only && only !== name) continue;
    await fn(t);
  }
  const { passed, failed } = t.summary();
  console.log("=================================================================");
  console.log(`📊 Test Summary: ${passed}/${passed + failed} Passed, ${failed} Failed`);
  console.log("=================================================================");
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error("Fatal test runner error:", err);
  process.exit(1);
});
