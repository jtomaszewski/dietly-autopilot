import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { type Clock, runWhenOnline, waitUntilOnline } from './online.ts';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const networkError = () => new TypeError('fetch failed', { cause: new Error('ENOTFOUND') });

/** Answers each probe from `results`, then stays online. */
function stubProbes(...results: boolean[]): () => number {
  let probes = 0;
  globalThis.fetch = (async () => {
    if (results[probes++] === false) throw networkError();
    return new Response(null, { status: 200 });
  }) as typeof fetch;
  return () => probes;
}

/** A clock whose sleeps finish instantly; `asleepMs[i]` is how long the Mac slept during sleep i. */
function fakeClock(...asleepMs: number[]): Clock & { sleeps: number } {
  let now = 0;
  return {
    sleeps: 0,
    now: () => now,
    async sleep(ms) {
      now += ms + (asleepMs[this.sleeps++] ?? 0);
    },
  };
}

test('returns after one stable online period', async () => {
  const probes = stubProbes();
  const clock = fakeClock();
  await waitUntilOnline(clock);
  assert.equal(clock.sleeps, 1);
  assert.equal(probes(), 2);
});

test('keeps waiting while the network is down', async () => {
  stubProbes(false, false, true, true);
  const clock = fakeClock();
  await waitUntilOnline(clock);
  assert.equal(clock.sleeps, 3);
});

test('ignores a dark wake: online, but the Mac slept right after', async () => {
  stubProbes();
  const clock = fakeClock(15 * 60_000);
  await waitUntilOnline(clock);
  assert.equal(clock.sleeps, 2);
});

test('starts over when the network drops mid-run', async () => {
  stubProbes();
  let runs = 0;
  await runWhenOnline(async () => {
    if (++runs === 1) throw networkError();
  }, fakeClock());
  assert.equal(runs, 2);
});

test('gives up after three network failures', async () => {
  stubProbes();
  let runs = 0;
  await assert.rejects(
    runWhenOnline(async () => {
      runs++;
      throw networkError();
    }, fakeClock()),
    /fetch failed/,
  );
  assert.equal(runs, 3);
});

test('does not retry other errors', async () => {
  stubProbes();
  let runs = 0;
  await assert.rejects(
    runWhenOnline(async () => {
      runs++;
      throw new Error('login → HTTP 401');
    }, fakeClock()),
    /401/,
  );
  assert.equal(runs, 1);
});
