const MAX_ATTEMPTS = 3;
const DAY_MS = 86_400_000;
const utcDay = time => Math.floor(time / DAY_MS);

export function createQueue({ dailyLimit, publish }) {
  const jobs = [];
  let nextId = 1;
  let previousRun = Promise.resolve();

  function enqueue({ workspaceId, requestId, destination, scheduledAt }) {
    const existing = jobs.find(
      job => job.workspaceId === workspaceId && job.requestId === requestId,
    );
    if (existing) return { ...existing };

    const job = {
      id: String(nextId++),
      workspaceId,
      requestId,
      destination,
      scheduledAt,
      status: 'queued',
      attempts: 0,
      sentAt: null,
      lastError: null,
    };
    jobs.push(job);
    return { ...job };
  }

  function cancel(id) {
    const job = jobs.find(row => row.id === id);
    if (job?.status !== 'queued') return false;
    job.status = 'cancelled';
    return true;
  }

  function list() {
    return jobs.map(job => ({ ...job }));
  }

  function sentOn(workspaceId, day) {
    return jobs.filter(
      job => job.status === 'sent' && job.workspaceId === workspaceId && utcDay(job.sentAt) === day,
    ).length;
  }

  async function runPass(now) {
    const due = jobs
      .filter(job => job.status === 'queued' && job.scheduledAt <= now)
      .sort((a, b) => a.scheduledAt - b.scheduledAt || Number(a.id) - Number(b.id));

    for (const job of due) {
      // It may have been cancelled while an earlier job was publishing.
      if (job.status !== 'queued') continue;
      if (sentOn(job.workspaceId, utcDay(now)) >= dailyLimit) continue;

      job.status = 'sending';
      job.attempts += 1;
      try {
        await publish({ ...job });
        job.status = 'sent';
        job.sentAt = now;
        job.lastError = null;
      } catch (error) {
        job.lastError = error instanceof Error ? error.message : String(error);
        job.status = job.attempts >= MAX_ATTEMPTS ? 'failed' : 'queued';
      }
    }
  }

  // Passes run one at a time, so two calls can never send the same job
  // or both use the last quota slot.
  function processDue(now) {
    const run = previousRun.then(() => runPass(now));
    previousRun = run.catch(() => {});
    return run;
  }

  return { enqueue, cancel, list, processDue };
}
