/** Runs `fn` until `minMs` have passed (at least `minRuns` times) and returns ms per run (median). */
export function measure(fn: () => void, minRuns = 5, minMs = 300): { median: number; runs: number } {
  fn(); // warm-up
  const times: number[] = [];
  const start = performance.now();
  while (times.length < minRuns || performance.now() - start < minMs) {
    const t = performance.now();
    fn();
    times.push(performance.now() - t);
  }
  times.sort((a, b) => a - b);
  return { median: times[Math.floor(times.length / 2)] ?? 0, runs: times.length };
}

/** Prints a results table: name, ms per run, and how it compares with a budget. */
export function report(title: string, rows: { name: string; ms: number; budget: number }[]): void {
  const lines = rows.map(
    (r) =>
      `  ${r.name.padEnd(52)} ${r.ms.toFixed(2).padStart(9)} ms   (límite ${r.budget} ms) ${r.ms <= r.budget ? 'OK' : 'LENTO'}`,
  );
  const newline = String.fromCharCode(10);
  console.log([`${newline}${title}`, ...lines].join(newline));
}
