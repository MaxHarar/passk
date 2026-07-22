import type { Msg, Provider } from "../types";
import { ScriptedProvider } from "./scripted";
import { spawn } from "node:child_process";

/** Ollama local server — any pulled model. https://ollama.com */
export function ollamaProvider(model: string, baseUrl = "http://localhost:11434"): Provider {
  return {
    name: `ollama/${model}`,
    async chat(messages: Msg[]): Promise<string> {
      const res = await fetch(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model, messages, stream: false, options: { temperature: 0 } }),
      });
      if (!res.ok) throw new Error(`ollama ${res.status}: ${await res.text()}`);
      const data = (await res.json()) as { message?: { content?: string } };
      return data.message?.content ?? "";
    },
  };
}

/** Anthropic Messages API — requires ANTHROPIC_API_KEY. */
export function anthropicProvider(model: string): Provider {
  return {
    name: `anthropic/${model}`,
    async chat(messages: Msg[]): Promise<string> {
      const apiKey = process.env.ANTHROPIC_API_KEY;
      if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set");
      const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
      const rest = messages.filter((m) => m.role !== "system");
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model, system, messages: rest, max_tokens: 1024, temperature: 0 }),
      });
      if (!res.ok) throw new Error(`anthropic ${res.status}: ${await res.text()}`);
      const data = (await res.json()) as { content?: Array<{ type: string; text?: string }> };
      return data.content?.filter((b) => b.type === "text").map((b) => b.text ?? "").join("") ?? "";
    },
  };
}

/**
 * Claude Code CLI — uses your existing `claude` login (subscription billing,
 * no API key needed). Each call is a fresh single-shot `claude --print`; the
 * conversation is serialized into the prompt.
 */
export function claudeCodeProvider(model: string): Provider {
  return {
    name: `claude-code/${model}`,
    chat(messages: Msg[]): Promise<string> {
      const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
      const transcript = messages
        .filter((m) => m.role !== "system")
        .map((m) => (m.role === "user" ? `USER: ${m.content}` : `ASSISTANT: ${m.content}`))
        .join("\n\n");
      const prompt = `${transcript}\n\nRespond now as ASSISTANT with the single JSON action object only.`;

      const env = { ...process.env };
      // Nested-session guard + force subscription auth over any stray API keys.
      delete env.CLAUDECODE;
      delete env.ANTHROPIC_API_KEY;
      delete env.ANTHROPIC_AUTH_TOKEN;

      return new Promise((resolve, reject) => {
        const child = spawn(
          "claude",
          // --exclude-dynamic-system-prompt-sections strips CLI-injected context
          // (account email, date) that would otherwise contaminate the eval.
          ["--print", "--model", model, "--tools", "", "--output-format", "text", "--exclude-dynamic-system-prompt-sections", "--setting-sources", "", "--system-prompt", system],
          { env, stdio: ["pipe", "pipe", "pipe"] },
        );
        let out = "";
        let err = "";
        const timer = setTimeout(() => {
          child.kill();
          reject(new Error("claude CLI timeout (120s)"));
        }, 120_000);
        child.stdout.on("data", (d) => (out += d));
        child.stderr.on("data", (d) => (err += d));
        child.on("close", (code) => {
          clearTimeout(timer);
          if (code === 0) resolve(out.trim());
          else reject(new Error(`claude CLI exit ${code}: ${err.slice(0, 400)}`));
        });
        child.stdin.write(prompt);
        child.stdin.end();
      });
    },
  };
}

export function makeProvider(kind: string, model: string): Provider {
  switch (kind) {
    case "ollama":
      return ollamaProvider(model);
    case "anthropic":
      return anthropicProvider(model);
    case "claude-code":
      return claudeCodeProvider(model);
    case "scripted":
      return new ScriptedProvider();
    default:
      throw new Error(`unknown provider: ${kind} (expected ollama | anthropic | claude-code | scripted)`);
  }
}
