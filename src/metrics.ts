/**
 * Unbiased estimators over n trials with c successes.
 *
 *   pass@k  = P(at least one of k sampled trials succeeds) = 1 - C(n-c,k)/C(n,k)
 *   pass^k  = P(all k sampled trials succeed)              =     C(c,k)/C(n,k)
 *
 * pass@k is the classic capability metric (Chen et al. 2021). pass^k is the
 * reliability metric introduced with τ-bench (Yao et al. 2024): agents in
 * production must succeed every time, not once in k tries.
 */

function comb(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  k = Math.min(k, n - k);
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

export function passAtK(n: number, c: number, k: number): number {
  if (k > n) throw new Error(`k=${k} exceeds trials n=${n}`);
  return 1 - comb(n - c, k) / comb(n, k);
}

export function passHatK(n: number, c: number, k: number): number {
  if (k > n) throw new Error(`k=${k} exceeds trials n=${n}`);
  return comb(c, k) / comb(n, k);
}

export { comb };
