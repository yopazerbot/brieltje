/**
 * Runs a list of steps one by one, each on its own: one that throws is logged by its name and the
 * others still run. For handlers that set many parts of the page at once (main.ts: the server's welcome),
 * where one part failing must not leave the rest as it was. node tests it (steps.test.mjs).
 */
export type Step = readonly [name: string, run: () => void];

/** Runs `steps` in order; returns the names of those that threw (each logged as `what: name`). */
export function runSteps(what: string, steps: readonly Step[], log: (...args: unknown[]) => void = console.error): string[] {
  const failed: string[] = [];
  for (const [name, run] of steps) {
    try {
      run();
    } catch (err) {
      failed.push(name);
      log(`${what}: ${name} failed`, err);
    }
  }
  return failed;
}
