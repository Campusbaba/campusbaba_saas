import type { AppContainer } from "../composition/container";

type Job = { name: string; everyMs: number; run: (c: AppContainer) => Promise<void> };

const jobs: Job[] = [];

/** Registers a recurring background job (single-instance scheduler). */
export function defineJob(job: Job): void {
  jobs.push(job);
}

export function registeredJobs(): ReadonlyArray<Job> {
  return jobs;
}

/** Starts all jobs. Each run is isolated so one failing job cannot stop the others. */
export function registerScheduledJobs(container: AppContainer): void {
  for (const job of jobs) {
    let running = false;
    const tick = async () => {
      if (running) return;
      running = true;
      try {
        await job.run(container);
        await container.durability.flush();
      } catch (err: any) {
        console.error(`❌ Job '${job.name}' failed:`, err?.message || err);
      } finally {
        running = false;
      }
    };
    const t = setInterval(() => void tick(), job.everyMs);
    t.unref();
  }
}
