import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startRecordingProxy } from "../../../../../tests/helpers/recordingProxy";
import { ProxyService } from "../../../network/proxyService";
import { GitHubForge } from "./githubForge";

// Intent (issue #254, "In-process"): a forge API read has no fetcher of its own, so the proxy setting carries it.
describe("a GitHub API read and the proxy setting", () => {
  let upstream: Server;
  let port: number;
  let proxy: Awaited<ReturnType<typeof startRecordingProxy>>;
  let stored = { address: "", skip: [] as string[] };
  let service: ProxyService;

  beforeEach(async () => {
    upstream = createServer((_req, res) => {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ id: 1296269, full_name: "octocat/Hello-World" }));
    });
    await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
    port = (upstream.address() as AddressInfo).port;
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
    upstream.closeAllConnections();
    await new Promise((resolve) => proxy.server.close(resolve));
    await new Promise((resolve) => upstream.close(resolve));
  });

  function forge(host: string) {
    return new GitHubForge(
      { kind: "github", host: "github.com", dir: "" },
      { token: async () => "gho_fixture", apiBaseUrl: `http://${host}:${port}` },
    );
  }

  it("goes through the proxy for a named host", async () => {
    service.save(proxy.url, "");
    const answer = await forge("forge.example").api?.call("GET", "/repos/octocat/Hello-World");
    expect(answer?.status).toBe(200);
    expect(proxy.seen.map((seen) => seen.target)).toEqual([`forge.example:${port}`]);
  });

  it("connects directly to a loopback host", async () => {
    service.save(proxy.url, "");
    const answer = await forge("127.0.0.1").api?.call("GET", "/repos/octocat/Hello-World");
    expect(answer?.status).toBe(200);
    expect(proxy.seen).toEqual([]);
  });
});
