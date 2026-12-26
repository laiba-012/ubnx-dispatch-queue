import test from 'node:test';
import assert from 'node:assert/strict';
import { createQueue } from '../queue.mjs';

const T = Date.UTC(2027, 0, 5, 10);
const DAY = 86_400_000;

function setup({ dailyLimit = 5, publish } = {}) {
  const sent = [];
  const queue = createQueue({ dailyLimit, publish: publish ?? (async job => sent.push(job.requestId)) });
  const add = (requestId, extra = {}) =>
    queue.enqueue({ workspaceId: 'a', requestId, destination: 'x', scheduledAt: T - 1, ...extra });
  return { queue, add, sent };
}

test('request id is unique per workspace, and a replay keeps the original', () => {
  const { queue, add } = setup();
  const first = add('r');
  const other = add('r', { workspaceId: 'b' });
  const replay = add('r', { destination: 'y', scheduledAt: T + 1 });
  assert.notEqual(other.id, first.id);
  assert.deepEqual(replay, first);
  assert.equal(queue.list().length, 2);
});

test('a job due exactly now is sent, a future one is not', async () => {
  const { queue, add, sent } = setup();
  add('now', { scheduledAt: T });
  add('later', { scheduledAt: T + 1 });
  await queue.processDue(T);
  assert.deepEqual(sent, ['now']);
});

test('a cancelled job never reaches the publisher', async () => {
  const { queue, add, sent } = setup();
  queue.cancel(add('r').id);
  await queue.processDue(T);
  assert.deepEqual(sent, []);
});

test('daily limit is per workspace', async () => {
  const { queue, add, sent } = setup({ dailyLimit: 1 });
  add('a1');
  add('a2');
  add('b1', { workspaceId: 'b' });
  await queue.processDue(T);
  assert.deepEqual(sent, ['a1', 'b1']);
});

test('a new UTC day opens new capacity', async () => {
  const { queue, add, sent } = setup({ dailyLimit: 1 });
  add('a1');
  add('a2');
  await queue.processDue(T);
  await queue.processDue(T + DAY);
  assert.deepEqual(sent, ['a1', 'a2']);
});

test('a rejection does not stop other jobs; third failure is final', async () => {
  const calls = [];
  const { queue, add } = setup({
    publish: async job => {
      calls.push(job.requestId);
      if (job.requestId === 'bad') throw new Error('rejected');
    },
  });
  add('bad');
  add('good');
  await queue.processDue(T);
  assert.equal(queue.list()[0].status, 'queued');
  assert.equal(queue.list()[1].status, 'sent');
  await queue.processDue(T);
  await queue.processDue(T);
  await queue.processDue(T);
  const bad = queue.list()[0];
  assert.equal(bad.status, 'failed');
  assert.equal(bad.attempts, 3);
  assert.equal(bad.lastError, 'rejected');
  assert.equal(calls.filter(id => id === 'bad').length, 3);
});

test('success after a failure clears the old error', async () => {
  let fail = true;
  const { queue, add } = setup({
    publish: async () => { if (fail) { fail = false; throw new Error('once'); } },
  });
  add('r');
  await queue.processDue(T).catch(() => {});
  await queue.processDue(T);
  const [job] = queue.list();
  assert.equal(job.status, 'sent');
  assert.equal(job.attempts, 2);
  assert.equal(job.lastError, null);
});

test('overlapping calls publish once and share the daily limit', async () => {
  const { queue, add, sent } = setup({ dailyLimit: 1 });
  add('a1');
  add('a2');
  await Promise.all([queue.processDue(T), queue.processDue(T)]);
  assert.deepEqual(sent, ['a1']);
});

test('cancel returns false while the job is being sent', async () => {
  let release, started;
  const hasStarted = new Promise(resolve => { started = resolve; });
  const { queue, add } = setup({
    publish: () => new Promise(resolve => { release = resolve; started(); }),
  });
  const job = add('r');
  const run = queue.processDue(T);
  await hasStarted;
  assert.equal(queue.list()[0].status, 'sending');
  assert.equal(queue.cancel(job.id), false);
  release();
  await run;
  assert.equal(queue.list()[0].status, 'sent');
});
