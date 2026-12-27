import { tellFault } from '../tellFault';

/**
 * Runs a list of steps one by one, each on its own: one that throws is told by its name (tellFault.ts) and the
 * others still run. For handlers that set many parts of the page at once (main.ts: the server's welcome),
 * where one part failing must not leave the rest as it was. node tests it (steps.test.mjs).
 */
export type Step = readonly [name: string, run: () => void];

/** Runs `steps` in order; returns the names of those that threw (each told as `what: name`). */
export function runSteps(what: string, steps: readonly Step[], tell: (what: string, err: unknown) => void = tellFault): string[] {
  const failed: string[] = [];
  for (const [name, run] of steps) {
    try {
      run();
    } catch (err) {
      failed.push(name);
      tell(`${what}: ${name} failed`, err);
    }
  }
  return failed;
}

/**
 * The same for what runs with every picture (main.ts: what moves round you). The list is made once, and running it makes
 * nothing; a step that throws is told once a visit (tellFault) and tried again with the next picture.
 */
export function everyPicture(what: string, steps: readonly Step[], tell: (what: string, err: unknown) => void = tellFault): () => void {
  return () => {
    for (let i = 0; i < steps.length; i++) {
      try {
        steps[i][1]();
      } catch (err) {
        tell(`${what}: ${steps[i][0]} failed`, err);
      }
    }
  };
}
