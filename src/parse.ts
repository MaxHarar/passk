import type { Action } from "./types";

/**
 * Extract the model's action from raw text. Lenient on wrapping (prose,
 * code fences) but strict on shape: exactly one of {tool,args} or {answer}.
 * Returns null when no valid action can be extracted — the runner counts
 * that against the model, because format discipline is part of reliability.
 */
export function parseAction(raw: string): Action | null {
  const candidate = extractJson(raw);
  if (candidate === null) return null;
  let obj: unknown;
  try {
    obj = JSON.parse(candidate);
  } catch {
    return null;
  }
  if (typeof obj !== "object" || obj === null) return null;
  const rec = obj as Record<string, unknown>;
  if (typeof rec.answer === "string") return { answer: rec.answer };
  if (typeof rec.tool === "string") {
    const args =
      typeof rec.args === "object" && rec.args !== null
        ? (rec.args as Record<string, unknown>)
        : {};
    return { tool: rec.tool, args };
  }
  return null;
}

/** Find the first balanced top-level JSON object in the text. */
function extractJson(raw: string): string | null {
  const text = raw.replace(/```(?:json)?/g, "");
  const start = text.indexOf("{");
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\") {
      escaped = true;
      continue;
    }
    if (ch === '"') inString = !inString;
    if (inString) continue;
    if (ch === "{") depth++;
    if (ch === "}") {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}
