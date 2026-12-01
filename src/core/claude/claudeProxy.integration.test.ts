import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { query } from "@anthropic-ai/claude-agent-sdk";
import { proxyEnvOf } from "@shared/proxy";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { writeMockClaudeClient } from "../../../tests/e2e/mockClaudeClient";
import { type StubApi, startStubApi } from "../../../tests/helpers/anthropicDialect";
import { startRecordingProxy } from "../../../tests/helpers/recordingProxy";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import { seatSpec } from "../../../tests/helpers/seatSession";
import { resolveClaudeExecutable } from "./claudeCli";
import { MessageQueue, userMessage } from "./claudeQueryCore";
import { claudeSessionOptions } from "./claudeSessionOptions";

// Intent (issue #254, "Children"): the boxed Claude client reads the proxy variables hostEnv hands it, so its
// provider request goes through the captain's proxy; with none set it connects directly. Dummy
// credentials and a local API stand in for Anthropic, as in claudeEntrypoint.integration.test.ts.
vi.setConfig({ testTimeout: 20_000 });

const MODEL = "claude-haiku-4-5";
const PROVIDER = "claude-api.example";
let api: StubApi;
beforeAll(async () => {
  api = await startStubApi(() => true);
});
afterAll(async () => {
  await api.close();
});

async function oneTurn(proxyEnv: Record<string, string>, baseUrl: string): Promise<boolean> {
  const home = scratchDir("infinitary-claude-proxy-");
  const cwd = join(home, "repo");
  mkdirSync(cwd);
  const client = resolveClaudeExecutable();
  const executable = writeMockClaudeClient(home, {
    turns: { baseUrl, maxRetries: 0, ...(client ? { client } : {}) },
  });
  const sessionId = randomUUID();
  const options = claudeSessionOptions({
    spec: seatSpec({
      cwd,
      sessionsDir: join(home, "sessions"),
      binding: { backend: "claude", accountId: "acct_claude_proxy" },
      model: { provider: "anthropic-claude", id: MODEL },
      tools: [],
    }),
    env: { PATH: process.env.PATH ?? "", HOME: home, ...proxyEnv },
    executable,
    stderr: () => {},
    attachment: { model: MODEL, session: { sessionId } },
  });
  const input = new MessageQueue();
  const session = query({ prompt: input, options });
  let answered = false;
  try {
    input.push(userMessage("Say left."));
    for await (const message of session) {
      if (message.type === "result") {
        answered = !message.is_error;
        input.close();
      }
    }
  } finally {
    input.close();
    session.close();
  }
  return answered;
}

describe("the boxed Claude client and the proxy setting", () => {
  it("sends its provider request through the proxy when the variables are set", async () => {
    const port = Number(new URL(api.url).port);
    const proxy = await startRecordingProxy(port);
    try {
      const env = proxyEnvOf({ address: proxy.url, skip: [] });
      expect(await oneTurn(env, `http://${PROVIDER}:${port}`)).toBe(true);
      expect(proxy.seen.some((seen) => seen.target.startsWith(`${PROVIDER}:${port}`))).toBe(true);
    } finally {
      proxy.server.closeAllConnections();
      await new Promise((resolve) => proxy.server.close(resolve));
    }
  });

  it("never sends a loopback provider through the proxy", async () => {
    const port = Number(new URL(api.url).port);
    const proxy = await startRecordingProxy(port);
    try {
      const env = proxyEnvOf({ address: proxy.url, skip: [] });
      expect(await oneTurn(env, api.url)).toBe(true);
      expect(proxy.seen).toEqual([]);
    } finally {
      proxy.server.closeAllConnections();
      await new Promise((resolve) => proxy.server.close(resolve));
    }
  });
});
