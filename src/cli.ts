#!/usr/bin/env bun
import { TASKS } from "./tasks";
import { makeProvider } from "./providers";
import { runTask } from "./runner";
import { passAtK, passHatK } from "./metrics";
import type { TaskReport } from "./types";

function usage(): never {
  console.error(
    [
      "usage: passk run --provider <ollama|anthropic|claude-code|scripted> [options]",
      "",
      "options:",
      "  --model <name>     model name (required for real providers)",
      "  --trials <n>       trials per task (default 4)",
      "  --k <k>            k for pass@k / pass^k (default 2, must be <= trials)",
      "  --tasks <ids>      comma-separated task id filter",
      "  --expect-perfect   exit 1 unless every trial passes (CI mode)",
    ].join("\n"),
  );
  process.exit(2);
}

function fmt(x: number): string {
  return x.toFixed(3);
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv[0] !== "run") usage();
  const opt = new Map<string, string>();
  let expectPerfect = false;
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--expect-perfect") expectPerfect = true;
    else if (a.startsWith("--")) opt.set(a.slice(2), argv[++i] ?? "");
  }
  const providerKind = opt.get("provider") ?? usage();
  const model = opt.get("model") ?? "";
  const trials = Number(opt.get("trials") ?? 4);
  const k = Number(opt.get("k") ?? 2);
  if (!Number.isInteger(trials) || trials < 1) usage();
  if (!Number.isInteger(k) || k < 1 || k > trials) {
    console.error(`error: k must be an integer in [1, trials=${trials}]`);
    process.exit(2);
  }
  if (providerKind !== "scripted" && !model) {
    console.error("error: --model is required for real providers");
    process.exit(2);
  }

  const filter = opt.get("tasks")?.split(",").map((s) => s.trim()).filter(Boolean);
  const tasks = filter ? TASKS.filter((t) => filter.includes(t.id)) : TASKS;
  if (tasks.length === 0) {
    console.error("error: no tasks matched");
    process.exit(2);
  }

  const provider = makeProvider(providerKind, model);
  console.log(`passk — provider=${provider.name} trials=${trials} k=${k} tasks=${tasks.length}\n`);

  const reports: TaskReport[] = [];
  let allPass = true;
  for (const task of tasks) {
    const results = await runTask(provider, task, trials, (r) => {
      console.log(`  ${r.taskId} trial ${r.trial}/${trials}: ${r.pass ? "PASS" : "FAIL"} (${r.reason}) [${r.turns} turns]`);
    });
    const c = results.filter((r) => r.pass).length;
    if (c < trials) allPass = false;
    reports.push({ taskId: task.id, n: trials, c, passAtK: passAtK(trials, c, k), passHatK: passHatK(trials, c, k) });
  }

  const w = Math.max(...reports.map((r) => r.taskId.length), 4);
  console.log(`\n${"task".padEnd(w)}  n  c  pass@${k}  pass^${k}`);
  for (const r of reports) {
    console.log(`${r.taskId.padEnd(w)}  ${r.n}  ${r.c}  ${fmt(r.passAtK)}   ${fmt(r.passHatK)}`);
  }
  const aggAt = reports.reduce((s, r) => s + r.passAtK, 0) / reports.length;
  const aggHat = reports.reduce((s, r) => s + r.passHatK, 0) / reports.length;
  console.log(`${"aggregate".padEnd(w)}  -  -  ${fmt(aggAt)}   ${fmt(aggHat)}`);

  if (expectPerfect && !allPass) {
    console.error("\nexpect-perfect: at least one trial failed");
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
