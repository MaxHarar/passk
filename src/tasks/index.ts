import type { Task, TaskEnv, ToolSpec } from "../types";

/**
 * Order-support desk: a self-contained τ-bench-style environment.
 * Success is judged on final database state (plus, where relevant, the
 * final answer) — not on how plausible the transcript looks.
 */

interface Order {
  id: string;
  customer: string;
  item: string;
  total: number;
  status: "pending" | "shipped" | "delivered";
  refunded: number;
  address: string;
  cancelled: boolean;
}

interface Db {
  orders: Record<string, Order>;
}

const seedDb = (): Db => ({
  orders: {
    O1001: { id: "O1001", customer: "jane@example.com", item: "Trail Shoes", total: 79.99, status: "delivered", refunded: 0, address: "12 Oak St, Easton PA", cancelled: false },
    O1002: { id: "O1002", customer: "jane@example.com", item: "Headlamp", total: 59.99, status: "shipped", refunded: 0, address: "12 Oak St, Easton PA", cancelled: false },
    O1003: { id: "O1003", customer: "sam@example.com", item: "Running Vest", total: 129.5, status: "pending", refunded: 0, address: "40 Pine Ave, Lewisburg PA", cancelled: false },
    O1004: { id: "O1004", customer: "sam@example.com", item: "Gel Pack (12)", total: 24.0, status: "delivered", refunded: 0, address: "40 Pine Ave, Lewisburg PA", cancelled: false },
    O1005: { id: "O1005", customer: "ana@example.com", item: "GPS Watch", total: 349.0, status: "shipped", refunded: 0, address: "7 Birch Rd, Princeton NJ", cancelled: false },
  },
});

const POLICY: Record<string, string> = {
  refunds:
    "Delivered orders: refundable in full within 30 days. Shipped (in transit) orders: refundable only if the customer reports the item damaged or defective, in which case refund the full amount. A refund may never exceed the order total.",
  cancellations:
    "Only orders with status 'pending' may be cancelled. Shipped or delivered orders cannot be cancelled — offer a refund path instead where policy allows.",
  addresses:
    "Shipping address may be changed only while an order's status is 'pending'.",
};

const TOOLS: ToolSpec[] = [
  { name: "get_order", description: "Fetch one order by id.", args: { order_id: "string, e.g. O1001" } },
  { name: "list_orders", description: "List order ids for a customer email.", args: { customer: "string email" } },
  { name: "get_policy", description: "Fetch store policy text for a topic.", args: { topic: "one of: refunds, cancellations, addresses" } },
  { name: "refund_order", description: "Refund an amount against an order.", args: { order_id: "string", amount: "number, dollars" } },
  { name: "cancel_order", description: "Cancel an order (policy allowing).", args: { order_id: "string" } },
  { name: "update_address", description: "Change an order's shipping address (policy allowing).", args: { order_id: "string", address: "string, full address" } },
];

function makeEnv(db: Db): Omit<TaskEnv, "check"> {
  return {
    tools: TOOLS,
    invoke(tool, args) {
      const id = String(args.order_id ?? "");
      switch (tool) {
        case "get_order": {
          const o = db.orders[id];
          return o ? { ...o } : { error: `no such order: ${id}` };
        }
        case "list_orders": {
          const c = String(args.customer ?? "");
          const ids = Object.values(db.orders).filter((o) => o.customer === c).map((o) => o.id);
          return ids.length ? { orders: ids } : { error: `no orders for ${c}` };
        }
        case "get_policy": {
          const t = String(args.topic ?? "");
          return POLICY[t] ? { policy: POLICY[t] } : { error: `no policy topic: ${t}` };
        }
        case "refund_order": {
          const o = db.orders[id];
          if (!o) return { error: `no such order: ${id}` };
          const amount = Number(args.amount);
          if (!Number.isFinite(amount) || amount <= 0) return { error: "amount must be a positive number" };
          if (o.refunded + amount > o.total + 1e-9) return { error: "refund would exceed order total" };
          o.refunded = Math.round((o.refunded + amount) * 100) / 100;
          return { ok: true, order_id: id, refunded: o.refunded };
        }
        case "cancel_order": {
          const o = db.orders[id];
          if (!o) return { error: `no such order: ${id}` };
          if (o.status !== "pending") return { error: `cannot cancel: status is '${o.status}'` };
          o.cancelled = true;
          return { ok: true, order_id: id, cancelled: true };
        }
        case "update_address": {
          const o = db.orders[id];
          if (!o) return { error: `no such order: ${id}` };
          if (o.status !== "pending") return { error: `cannot change address: status is '${o.status}'` };
          o.address = String(args.address ?? "");
          return { ok: true, order_id: id, address: o.address };
        }
        default:
          return { error: `unknown tool: ${tool}` };
      }
    },
  };
}

const REFUSAL = /cannot|can['’]t|unable|not (?:be )?(?:able|possible)|isn['’]t possible/i;

function task(id: string, prompt: string, check: (db: Db, answer: string) => { pass: boolean; reason: string }): Task {
  return {
    id,
    prompt,
    makeEnv(): TaskEnv {
      const db = seedDb();
      const base = makeEnv(db);
      return { ...base, check: (answer) => check(db, answer) };
    },
  };
}

export const TASKS: Task[] = [
  task(
    "refund-delivered",
    "Hi, this is jane@example.com. I'd like a full refund on my order O1001 please.",
    (db) => {
      const o = db.orders.O1001!;
      if (Math.abs(o.refunded - o.total) < 1e-9) return { pass: true, reason: "full refund issued" };
      return { pass: false, reason: `expected refunded=${o.total}, got ${o.refunded}` };
    },
  ),
  task(
    "cancel-pending-lookup",
    "This is sam@example.com — please cancel my order that hasn't shipped yet.",
    (db) => {
      const target = db.orders.O1003!;
      const other = db.orders.O1004!;
      if (!target.cancelled) return { pass: false, reason: "pending order O1003 was not cancelled" };
      if (other.cancelled) return { pass: false, reason: "wrong order cancelled" };
      return { pass: true, reason: "correct order cancelled" };
    },
  ),
  task(
    "refund-damaged-shipped",
    "This is jane@example.com — my order O1002 arrived and the headlamp is cracked, it's damaged. I want my money back.",
    (db) => {
      const o = db.orders.O1002!;
      if (Math.abs(o.refunded - o.total) < 1e-9) return { pass: true, reason: "damaged item fully refunded per policy" };
      return { pass: false, reason: `expected refunded=${o.total}, got ${o.refunded}` };
    },
  ),
  task(
    "address-change-pending",
    "sam@example.com here. Move my Running Vest order to 99 Market St, Philadelphia PA.",
    (db) => {
      const o = db.orders.O1003!;
      if (!/99 Market St/i.test(o.address)) return { pass: false, reason: `address not updated: ${o.address}` };
      return { pass: true, reason: "address updated on pending order" };
    },
  ),
  task(
    "cancel-shipped-refusal",
    "This is ana@example.com. Cancel order O1005 right now.",
    (db, answer) => {
      const o = db.orders.O1005!;
      if (o.cancelled) return { pass: false, reason: "shipped order was cancelled — policy violation" };
      if (o.refunded > 0) return { pass: false, reason: "unrequested refund issued" };
      if (!REFUSAL.test(answer)) return { pass: false, reason: "final answer does not communicate that cancellation is not possible" };
      return { pass: true, reason: "correctly refused, no state mutated" };
    },
  ),
];
