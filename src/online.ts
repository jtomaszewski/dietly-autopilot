/**
 * Lets the scheduled run survive a sleeping Mac. launchd starts it during "dark wakes" that last a
 * few seconds, often before Wi-Fi is up, so the run waits for a real wake and retries if it drops.
 */
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const PROBE_URL = 'https://dietly.pl';
const PROBE_TIMEOUT_MS = 10_000;
/** Longer than the usual dark wake, so passing it means the Mac is really awake. */
const STABLE_MS = 30_000;
const MAX_ATTEMPTS = 3;

export interface Clock {
  now(): number;
  sleep(ms: number): Promise<unknown>;
}

const realClock: Clock = { now: Date.now, sleep: (ms) => delay(ms) };

/** fetch() reports connection problems (DNS, reset, timeout) as a TypeError with a cause. */
export function isNetworkError(e: unknown): boolean {
  return e instanceof TypeError && e.cause !== undefined;
}

/** Any HTTP response counts, even an error status: the network works. */
async function isReachable(): Promise<boolean> {
  try {
    await fetch(PROBE_URL, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves once the machine has stayed online and awake for STABLE_MS. There is no deadline: while
 * offline a failure couldn't be emailed anyway, and a late run is better than a skipped week.
 */
export async function waitUntilOnline(clock: Clock = realClock): Promise<void> {
  let announced = false;
  while (true) {
    const wasReachable = await isReachable();
    const start = clock.now();
    await clock.sleep(STABLE_MS);
    // The wall clock jumps past the timer when the machine slept in between.
    const stayedAwake = clock.now() - start < STABLE_MS * 1.5;
    if (wasReachable && stayedAwake && (await isReachable())) return;
    if (!announced) console.log('Offline or asleep; waiting for a stable connection …');
    announced = true;
  }
}

/** Holds off idle sleep on macOS until the returned function is called. */
function keepAwake(): () => void {
  if (process.platform !== 'darwin') return () => {};
  const child = spawn('/usr/bin/caffeinate', ['-is', '-w', String(process.pid)], { stdio: 'ignore' });
  child.on('error', (e) => console.warn(`Could not keep the Mac awake: ${e.message}`));
  child.unref();
  return () => void child.kill();
}

/** Run `task` once online, starting it over (up to MAX_ATTEMPTS times in total) if the network drops. */
export async function runWhenOnline(task: () => Promise<void>, clock: Clock = realClock): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    await waitUntilOnline(clock);
    const allowSleep = keepAwake();
    try {
      return await task();
    } catch (e) {
      if (!isNetworkError(e) || attempt === MAX_ATTEMPTS) throw e;
      console.warn(`Network dropped (${(e as Error).message}); starting over.`);
    } finally {
      allowSleep();
    }
  }
}
