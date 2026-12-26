# Findings

Run `npm test`. New tests are in `test/queue.test.mjs`. The 9 new tests fail on the starter code and pass now.

## 1. Request IDs shared between workspaces
- Reproduce: enqueue the same requestId in two workspaces.
- Expected: two jobs. Observed: the second call returned the first job.
- Change: match workspaceId and requestId.
- Test: checks that the two jobs have different ids.

## 2. Job due exactly now was skipped
- Reproduce: call processDue with now equal to scheduledAt.
- Expected: sent. Observed: not sent.
- Change: `<` to `<=`.
- Test: uses the exact boundary time.

## 3. Cancelled jobs were published
- Reproduce: enqueue, cancel, then processDue.
- Expected: no publish. Observed: published.
- Change: only queued jobs are picked.
- Test: checks that the publisher received nothing.

## 4. Daily limit was global and never reset
- Reproduce: limit 1, two workspaces, or process again the next day.
- Expected: separate limit per workspace and UTC day. Observed: one total for everything.
- Change: count sent jobs by workspace and UTC day.
- Tests: one uses two workspaces, one moves to the next day.

## 5. A rejection stopped the run
- Reproduce: make the publisher reject the first of two jobs.
- Expected: second job still runs, first fails for good after 3 attempts. Observed: processDue threw and stopped, and the code allowed a 4th attempt.
- Change: record the error and continue; `>` to `>=`.
- Test: checks the other job, the status and the attempt count.

## 6. Old error stayed after success
- Reproduce: fail once, then succeed.
- Expected: lastError is null. Observed: old message remained.
- Change: clear it on success.
- Test: checks lastError.

## 7. Overlapping calls published twice
- Reproduce: call processDue twice without awaiting.
- Expected: one publish. Observed: the same job was published twice.
- Change: processing passes run one after another.
- Test: checks the list of published jobs.

## 8. Cancel worked during sending
- Reproduce: hold the publisher open and call cancel.
- Expected: false. Observed: the job was still queued, so it could be cancelled.
- Change: set status to `sending` before publishing.
- Test: checks the status and the cancel result.

## Tradeoff
A slow publish delays all later calls, even for other workspaces. A publisher that awaits `processDue` inside itself would deadlock. Next, I would claim jobs one by one.

## Tools
I used Claude (AI) to write the fixes and tests. I ran `npm test` on my computer (10/10 passing).
