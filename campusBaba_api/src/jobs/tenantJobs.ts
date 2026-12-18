import { config } from "../config";
import { demoTenants, resetDemoTenant } from "../seed/demoData";
import { defineJob } from "./scheduler";
import { RlsTenantStore } from "../infrastructure/persistence/postgres/rlsTransaction";
import { generateInvoices, applyFines } from "../application/modules/fees";
import { processScheduledMessages } from "../application/modules/comms";
import { notifyAbsentees } from "../application/modules/notifications";
import { dunningQueue, sendRenewalReminder } from "../application/modules/platformOps";
import type { AppContainer } from "../composition/container";

/**
 * Background jobs (single-instance scheduler, see jobs/scheduler.ts). Every job runs per tenant
 * inside that tenant's RLS context, and every job is idempotent, so a restart or a double tick
 * never duplicates invoices, fines, SMS or reminders.
 *
 * Disable all jobs with JOBS_ENABLED=false (e.g. on secondary instances).
 */
const LIVE = new Set(["trialing", "active", "past_due"]);
const lastDaily = new Map<string, string>(); // `${job}|${tenant}` → YYYY-MM-DD (Dhaka)

/** Current date and hour in Asia/Dhaka (UTC+6, no DST). */
export function dhakaNow(now = new Date()) {
  const d = new Date(now.getTime() + 6 * 3600_000);
  return { date: d.toISOString().slice(0, 10), hour: d.getUTCHours(), day: d.getUTCDate() };
}

function liveTenants(c: AppContainer) {
  return c.platformSaas.listAllTenants().filter((t: any) => LIVE.has(t.subscriptionStatus));
}

function onceADay(job: string, tenant: string, date: string): boolean {
  const k = `${job}|${tenant}`;
  if (lastDaily.get(k) === date) return false;
  lastDaily.set(k, date);
  return true;
}

function setting(c: AppContainer, tenant: string, key: string, fallback: boolean): boolean {
  const gov: any = c.governance.getTenantGovernance(tenant);
  const v = gov?.automation?.[key] ?? gov?.notificationSettings?.[key];
  return typeof v === "boolean" ? v : fallback;
}

async function eachTenant(c: AppContainer, job: string, fn: (tenant: string) => Promise<void>) {
  for (const t of liveTenants(c)) {
    try {
      await RlsTenantStore.runWithTenantContext({ tenantId: t.subdomain }, () => fn(t.subdomain));
    } catch (err: any) {
      console.error(`❌ Job '${job}' failed for tenant ${t.subdomain}:`, err?.message || err);
    }
  }
}

export function defineTenantJobs(enabled: boolean) {
  if (!enabled) return;

  defineJob({
    name: "scheduled-messages",
    everyMs: 60_000,
    run: (c) => eachTenant(c, "scheduled-messages", async (t) => void (await processScheduledMessages(t))),
  });

  defineJob({
    name: "monthly-invoices",
    everyMs: 60 * 60_000,
    run: (c) => {
      const now = dhakaNow();
      if (now.hour < 6) return Promise.resolve();
      return eachTenant(c, "monthly-invoices", async (t) => {
        if (!setting(c, t, "autoGenerateInvoices", true) || !onceADay("invoices", t, now.date)) return;
        await generateInvoices({ periodDate: new Date(`${now.date}T00:00:00Z`), actorId: "system" });
      });
    },
  });

  defineJob({
    name: "daily-fines",
    everyMs: 60 * 60_000,
    run: (c) => {
      const now = dhakaNow();
      if (now.hour < 1) return Promise.resolve();
      return eachTenant(c, "daily-fines", async (t) => {
        if (!setting(c, t, "autoApplyFines", true) || !onceADay("fines", t, now.date)) return;
        applyFines(new Date(`${now.date}T00:00:00Z`));
      });
    },
  });

  defineJob({
    name: "absent-sms",
    everyMs: 15 * 60_000,
    run: (c) => {
      const now = dhakaNow();
      // After morning roll-call; notifyAbsentees is idempotent per attendance record.
      if (now.hour < 11 || now.hour >= 20) return Promise.resolve();
      return eachTenant(c, "absent-sms", async (t) => void (await notifyAbsentees(t, now.date)));
    },
  });

  defineJob({
    name: "dunning",
    everyMs: 6 * 60 * 60_000,
    run: async () => {
      const now = dhakaNow();
      if (now.hour < 9 || now.hour >= 20) return;
      for (const row of dunningQueue(7)) {
        const remind = row.status === "past_due" ? row.dunningCount < 4 : [7, 3, 1, 0].includes(Number(row.daysLeft));
        if (remind && onceADay("dunning", row.tenant, now.date)) await sendRenewalReminder(row.tenant);
      }
    },
  });

  // Demo workspaces: back to fresh demo data every DEMO_AUTO_RESET_HOURS hours (off when 0).
  const resetHours = config.demo.autoResetHours;
  if (resetHours > 0) {
    defineJob({
      name: "demo-reset",
      everyMs: resetHours * 60 * 60_000,
      run: async (c) => {
        for (const slug of demoTenants()) {
          if (!c.platformSaas.getTenant(slug)) continue;
          const r = await resetDemoTenant(slug);
          console.log(`🔄 Demo workspace '${slug}' reset (${r.students} students, ${r.invoices} invoices, ${r.durationMs} ms)`);
        }
      },
    });
  }
}
