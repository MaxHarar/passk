/** A chat message. Tool results are folded into `user` turns so any
 * text-in/text-out backend can play — that is the model-agnostic contract. */
export interface Msg {
  role: "system" | "user" | "assistant";
  content: string;
}

/** The entire provider contract. Implement this and the harness runs your model. */
export interface Provider {
  name: string;
  chat(messages: Msg[]): Promise<string>;
}

/** One action the model may take per turn: call a tool, or answer. */
export type Action =
  | { tool: string; args: Record<string, unknown> }
  | { answer: string };

export interface ToolSpec {
  name: string;
  description: string;
  /** JSON-ish arg documentation shown to the model. */
  args: Record<string, string>;
}

/** A task environment instance. Fresh per trial — trials must not share state. */
export interface TaskEnv {
  tools: ToolSpec[];
  /** Execute a tool call, returning a JSON-serializable observation. */
  invoke(tool: string, args: Record<string, unknown>): unknown;
  /** Judge success from final environment state + the agent's final answer. */
  check(finalAnswer: string): { pass: boolean; reason: string };
}

export interface Task {
  id: string;
  /** The user request given to the agent. */
  prompt: string;
  makeEnv(): TaskEnv;
}

export interface TrialResult {
  taskId: string;
  trial: number;
  pass: boolean;
  reason: string;
  turns: number;
}

export interface TaskReport {
  taskId: string;
  n: number;
  c: number;
  passAtK: number;
  passHatK: number;
}
