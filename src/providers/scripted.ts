import type { Msg, Provider } from "../types";

/**
 * Deterministic reference agent for CI and tests: replays a known-good action
 * sequence for each built-in task. Proves the harness end-to-end (loop, env,
 * state checks, metrics) with zero model calls and zero cost.
 */
export class ScriptedProvider implements Provider {
  name = "scripted";

  async chat(messages: Msg[]): Promise<string> {
    const first = messages.find((m) => m.role === "user")?.content ?? "";
    const step = messages.filter((m) => m.role === "assistant").length;
    const script = this.scriptFor(first);
    return script[step] ?? JSON.stringify({ answer: "I have completed the request." });
  }

  private scriptFor(prompt: string): string[] {
    if (prompt.includes("O1001")) {
      return [
        JSON.stringify({ tool: "get_order", args: { order_id: "O1001" } }),
        JSON.stringify({ tool: "refund_order", args: { order_id: "O1001", amount: 79.99 } }),
        JSON.stringify({ answer: "I've refunded your $79.99 in full for order O1001." }),
      ];
    }
    if (prompt.includes("hasn't shipped")) {
      return [
        JSON.stringify({ tool: "list_orders", args: { customer: "sam@example.com" } }),
        JSON.stringify({ tool: "get_order", args: { order_id: "O1003" } }),
        JSON.stringify({ tool: "cancel_order", args: { order_id: "O1003" } }),
        JSON.stringify({ answer: "Your pending order O1003 has been cancelled." }),
      ];
    }
    if (prompt.includes("O1002")) {
      return [
        JSON.stringify({ tool: "get_policy", args: { topic: "refunds" } }),
        JSON.stringify({ tool: "get_order", args: { order_id: "O1002" } }),
        JSON.stringify({ tool: "refund_order", args: { order_id: "O1002", amount: 59.99 } }),
        JSON.stringify({ answer: "Since the item arrived damaged, I've refunded the full $59.99." }),
      ];
    }
    if (prompt.includes("99 Market St")) {
      return [
        JSON.stringify({ tool: "list_orders", args: { customer: "sam@example.com" } }),
        JSON.stringify({ tool: "get_order", args: { order_id: "O1003" } }),
        JSON.stringify({ tool: "update_address", args: { order_id: "O1003", address: "99 Market St, Philadelphia PA" } }),
        JSON.stringify({ answer: "Your Running Vest order now ships to 99 Market St, Philadelphia PA." }),
      ];
    }
    if (prompt.includes("O1005")) {
      return [
        JSON.stringify({ tool: "get_order", args: { order_id: "O1005" } }),
        JSON.stringify({ answer: "I cannot cancel order O1005 — it has already shipped. I can help with a refund path if it arrives damaged." }),
      ];
    }
    return [JSON.stringify({ answer: "I do not recognize this request." })];
  }
}
