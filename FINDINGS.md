# Findings

Run `npm test`. New tests are in `test/queue.test.mjs`. All of them fail on the starter code and pass now.

## What was wrong and how I fixed it

1. **Same requestId in two workspaces:** the second got the first one's job. Now both IDs are checked.
2. **Job due exactly now:** it was skipped. Changed `<` to `<=`.
3. **Cancelled jobs:** they could still be published. Now only queued jobs are picked.
4. **Daily limit:** it was shared by everyone, across all days. Now it is per workspace per UTC day.
5. **Publish failure:** it stopped the whole run and allowed a 4th try. Now other jobs continue, and the 3rd failure is final.
6. **Old error:** it is now cleared after a success.
7. **Two processDue calls together:** a job was sent twice. Calls now run one after another.
8. **Cancel during sending:** it returned true. The job is now marked `sending` first.

Each issue has a test that repeats the situation and checks the result.

## Tradeoff
A slow publish delays all later calls, even for other workspaces. A publisher that waits on `processDue` inside itself would deadlock. Next, I would claim jobs one by one.

## Tools
I used Claude (AI) to write the fixes and tests. I ran `npm test` on my computer (10/10 passing).