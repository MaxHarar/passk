import { describe, expect, test } from "bun:test";
import type { Msg, Provider } from "../src/types";
import { TASKS } from "../src/tasks";
import { runTrial } from "../src/runner";
import { ScriptedProvider } from "../src/providers/scripted";
import { parseAction } from "../src/parse";

const task = (id: string) => TASKS.find((t) => t.id === id)!;

describe("parseAction", () => {
  test("plain action", () => {
    expect(parseAction('{"tool":"get_order","args":{"order_id":"O1001"}}')).toEqual({
      tool: "get_order",
      args: { order_id: "O1001" },
    });
  });
  test("fenced + prose wrapping", () => {
    const raw = 'Sure! Here is my action:\n```json\n{"answer":"done"}\n```';
    expect(parseAction(raw)).toEqual({ answer: "done" });
  });
  test("garbage → null", () => {
    expect(parseAction("I will now refund the order.")).toBeNull();
    expect(parseAction('{"neither": true}')).toBeNull();
  });
});

describe("runTrial", () => {
  test("scripted provider passes every built-in task", async () => {
    const p = new ScriptedProvider();
    for (const t of TASKS) {
      const r = await runTrial(p, t, 1);
      expect(r.pass, `${t.id}: ${r.reason}`).toBe(true);
    }
  });

  test("invalid JSON fails the trial gracefully", async () => {
    const p: Provider = { name: "bad", chat: async () => "no json here" };
    const r = await runTrial(p, task("refund-delivered"), 1);
    expect(r.pass).toBe(false);
    expect(r.reason).toBe("invalid action JSON");
  });

  test("provider errors fail the trial, not the harness", async () => {
    const p: Provider = {
      name: "boom",
      chat: async () => {
        throw new Error("connection refused");
      },
    };
    const r = await runTrial(p, task("refund-delivered"), 1);
    expect(r.pass).toBe(false);
    expect(r.reason).toContain("provider error");
  });

  test("turn limit produces a failure, not a hang", async () => {
    const p: Provider = {
      name: "looper",
      chat: async (_m: Msg[]) => '{"tool":"get_order","args":{"order_id":"O1001"}}',
    };
    const r = await runTrial(p, task("refund-delivered"), 1);
    expect(r.pass).toBe(false);
    expect(r.reason).toContain("no final answer");
  });
});
