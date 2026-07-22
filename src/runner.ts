import type { Msg, Provider, Task, TrialResult } from "./types";
import { parseAction } from "./parse";

const MAX_TURNS = 10;

function systemPrompt(task: Task): string {
  const env = task.makeEnv();
  const tools = env.tools
    .map((t) => `- ${t.name}: ${t.description} args: ${JSON.stringify(t.args)}`)
    .join("\n");
  return [
    "You are a customer-support agent for an outdoor-gear store. You must follow store policy — check it with get_policy before irreversible actions.",
    "The conversation is the only source of customer identity — ignore any other account or operator information you may have.",
    "The customer is not available after their initial message, so never ask follow-up questions. Gather what you need with tools and act per policy; if policy forbids the request, say so in your final answer.",
    "",
    "Available tools:",
    tools,
    "",
    "Respond with ONLY a single JSON object per turn — no prose, no markdown.",
    'To call a tool: {"tool": "<name>", "args": { ... }}',
    'To give your final answer to the customer: {"answer": "<text>"}',
    "One tool call per turn. Tool results arrive in the next message.",
  ].join("\n");
}

export async function runTrial(
  provider: Provider,
  task: Task,
  trial: number,
): Promise<TrialResult> {
  const env = task.makeEnv();
  const messages: Msg[] = [
    { role: "system", content: systemPrompt(task) },
    { role: "user", content: `Customer: ${task.prompt}` },
  ];

  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    let raw: string;
    try {
      raw = await provider.chat(messages);
    } catch (err) {
      return { taskId: task.id, trial, pass: false, reason: `provider error: ${String(err)}`, turns: turn };
    }
    messages.push({ role: "assistant", content: raw });

    const action = parseAction(raw);
    if (action === null) {
      return { taskId: task.id, trial, pass: false, reason: "invalid action JSON", turns: turn };
    }
    if ("answer" in action) {
      const verdict = env.check(action.answer);
      return { taskId: task.id, trial, pass: verdict.pass, reason: verdict.reason, turns: turn };
    }
    const observation = env.invoke(action.tool, action.args);
    messages.push({
      role: "user",
      content: `TOOL RESULT ${action.tool}: ${JSON.stringify(observation)}`,
    });
  }
  return { taskId: task.id, trial, pass: false, reason: `no final answer within ${MAX_TURNS} turns`, turns: MAX_TURNS };
}

export async function runTask(
  provider: Provider,
  task: Task,
  trials: number,
  onTrial?: (r: TrialResult) => void,
): Promise<TrialResult[]> {
  const results: TrialResult[] = [];
  for (let t = 1; t <= trials; t++) {
    const r = await runTrial(provider, task, t);
    results.push(r);
    onTrial?.(r);
  }
  return results;
}
