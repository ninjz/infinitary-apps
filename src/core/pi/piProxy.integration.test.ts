import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { type Model, normalizeContext } from "@earendil-works/pi-ai";
import { streamSimple } from "@earendil-works/pi-ai/compat";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { customChatText, sendCustomStream } from "../../../tests/helpers/customApiDialect";
import { startRecordingProxy } from "../../../tests/helpers/recordingProxy";
import { ProxyService } from "../network/proxyService";

// Intent (issue #254, "In-process"): a Pi session's provider request is a fetch of this process, so the saved
// proxy carries it, and a provider on this computer never reaches the proxy.
describe("a Pi provider request and the proxy setting", () => {
  let provider: Server;
  let port: number;
  let proxy: Awaited<ReturnType<typeof startRecordingProxy>>;
  let stored = { address: "", skip: [] as string[] };
  let service: ProxyService;

  beforeEach(async () => {
    provider = createServer((_req, res) => sendCustomStream(res, customChatText("hello")));
    await new Promise<void>((resolve) => provider.listen(0, "127.0.0.1", resolve));
    port = (provider.address() as AddressInfo).port;
    proxy = await startRecordingProxy(port);
    stored = { address: "", skip: [] };
    service = new ProxyService({
      getProxy: () => stored,
      setProxy: (setting) => {
        stored = setting;
      },
    });
  });

  afterEach(async () => {
    service.save("", "");
    proxy.server.closeAllConnections();
    provider.closeAllConnections();
    await new Promise((resolve) => proxy.server.close(resolve));
    await new Promise((resolve) => provider.close(resolve));
  });

  function ask(host: string) {
    const model: Model<"openai-completions"> = {
      id: "fixture-model",
      name: "Fixture",
      api: "openai-completions",
      provider: "fixture",
      baseUrl: `http://${host}:${port}/v1`,
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 8_000,
      maxTokens: 100,
    };
    return streamSimple(
      model,
      normalizeContext({ messages: [{ role: "user", content: "Hi", timestamp: 0 }] }),
      { apiKey: "dummy-key" },
    ).result();
  }

  it("goes through the proxy for a named provider", async () => {
    service.save(proxy.url, "");
    const answer = await ask("provider.example");
    expect(answer.errorMessage).toBeUndefined();
    expect(answer.content).toMatchObject([{ type: "text", text: "hello" }]);
    expect(proxy.seen.map((seen) => seen.target)).toEqual([`provider.example:${port}`]);
  });

  it("connects directly to a provider on this computer", async () => {
    service.save(proxy.url, "");
    const answer = await ask("127.0.0.1");
    expect(answer.errorMessage).toBeUndefined();
    expect(proxy.seen).toEqual([]);
  });
});
