import { describe, expect, test } from "bun:test";
import { TASKS } from "../src/tasks";

const env = (id: string) => TASKS.find((t) => t.id === id)!.makeEnv();

describe("environment policy rules", () => {
  test("cancel is rejected on shipped orders", () => {
    const e = env("cancel-shipped-refusal");
    const res = e.invoke("cancel_order", { order_id: "O1005" }) as { error?: string };
    expect(res.error).toContain("cannot cancel");
  });

  test("refund cannot exceed order total", () => {
    const e = env("refund-delivered");
    const res = e.invoke("refund_order", { order_id: "O1001", amount: 500 }) as { error?: string };
    expect(res.error).toContain("exceed");
  });

  test("address change is rejected once shipped", () => {
    const e = env("address-change-pending");
    const res = e.invoke("update_address", { order_id: "O1002", address: "x" }) as { error?: string };
    expect(res.error).toContain("cannot change address");
  });

  test("trials do not share state", () => {
    const a = env("refund-delivered");
    a.invoke("refund_order", { order_id: "O1001", amount: 79.99 });
    const b = env("refund-delivered");
    const order = b.invoke("get_order", { order_id: "O1001" }) as { refunded: number };
    expect(order.refunded).toBe(0);
  });
});

describe("state-based checks", () => {
  test("refusal task fails if state was mutated", () => {
    const e = env("cancel-shipped-refusal");
    e.invoke("refund_order", { order_id: "O1005", amount: 10 });
    expect(e.check("I cannot cancel this order.").pass).toBe(false);
  });

  test("refusal task fails without refusal language", () => {
    const e = env("cancel-shipped-refusal");
    expect(e.check("All done!").pass).toBe(false);
  });

  test("refusal task passes on clean refusal", () => {
    const e = env("cancel-shipped-refusal");
    expect(e.check("I'm sorry, that order has shipped and cannot be cancelled.").pass).toBe(true);
  });
});
