import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { ProxySetting } from "@shared/proxy";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startRecordingProxy } from "../../../tests/helpers/recordingProxy";
import { ProxyService } from "./proxyService";
import { activeProxy } from "./proxyState";

// Intent (issue #254, "In-process" and "Bypass"): once saved, every fetch of this process goes through the
// proxy, except loopback, private hosts and the person's list; an empty setting reaches nothing through it.

describe("the proxy setting carries this process's fetch", () => {
  let upstream: Server;
  let upstreamPort: number;
  let proxy: Awaited<ReturnType<typeof startRecordingProxy>>;
  let service: ProxyService;
  let stored: ProxySetting;

  beforeEach(async () => {
    upstream = createServer((_req, res) => res.end("from the provider"));
    await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
    upstreamPort = (upstream.address() as AddressInfo).port;
    proxy = await startRecordingProxy(upstreamPort);
    stored = { address: "", skip: [] };
    service = new ProxyService({
      getProxy: () => stored,
      setProxy: (s) => {
        stored = s;
      },
    });
  });

  afterEach(async () => {
    service.save("", "");
    proxy.server.closeAllConnections();
    upstream.closeAllConnections();
    await new Promise((r) => proxy.server.close(r));
    await new Promise((r) => upstream.close(r));
  });

  it("sends a request to a public name through the proxy once saved", async () => {
    expect(service.save(proxy.url, "").ok).toBe(true);
    const answer = await fetch(`http://provider.example:${upstreamPort}/v1/messages`);
    expect(await answer.text()).toBe("from the provider");
    expect(proxy.seen.map((s) => s.target)).toEqual([`provider.example:${upstreamPort}`]);
  });

  it("connects a loopback request directly, never through the proxy", async () => {
    service.save(proxy.url, "");
    const answer = await fetch(`http://127.0.0.1:${upstreamPort}/`);
    expect(await answer.text()).toBe("from the provider");
    expect(proxy.seen).toEqual([]);
  });

  it("connects a name on the person's list directly", async () => {
    service.save(proxy.url, "skipped.example");
    await fetch(`http://skipped.example:${upstreamPort}/`).catch(() => undefined);
    expect(proxy.seen).toEqual([]);
  });

  it("reaches nothing through the proxy while the address is empty, and again after clearing it", async () => {
    service.save("", "");
    await fetch(`http://provider.example:${upstreamPort}/`).catch(() => undefined);
    service.save(proxy.url, "");
    expect(activeProxy().address).toBe(proxy.url);
    service.save("", "");
    expect(activeProxy().address).toBe("");
    await fetch(`http://provider.example:${upstreamPort}/`).catch(() => undefined);
    expect(proxy.seen).toEqual([]);
  });

  it("tells the first mate's seat only when the saved setting changed", () => {
    const told: ProxySetting[] = [];
    const watched = new ProxyService(
      {
        getProxy: () => stored,
        setProxy: (s) => {
          stored = s;
        },
      },
      { changed: (s) => told.push(s) },
    );
    watched.save(proxy.url, "");
    watched.save(proxy.url, "");
    watched.save("", "");
    expect(told.map((s) => s.address)).toEqual([proxy.url, ""]);
  });

  it("refuses an address it does not take and keeps what was saved", () => {
    service.save(proxy.url, "");
    expect(service.save("socks5://x:1", "").ok).toBe(false);
    expect(stored.address).toBe(proxy.url);
  });
});
