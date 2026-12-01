import { afterEach, describe, expect, it } from "vitest";
import { hostEnv } from "./hostEnv";
import { setActiveProxy } from "./network/proxyState";

// Intent (issue #254, "Children"): hostEnv adds the proxy variables only while a proxy is set; empty leaves inherited ones alone.
const KEYS = ["HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "https_proxy", "http_proxy", "no_proxy"];

describe("hostEnv and the proxy setting", () => {
  const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  afterEach(() => {
    setActiveProxy({ address: "", skip: [] });
    for (const k of KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it("adds all six variables while a proxy is set, replacing an inherited one", () => {
    process.env.HTTPS_PROXY = "http://inherited.example:1";
    setActiveProxy({ address: "http://127.0.0.1:7890", skip: ["github.com"] });
    const env = hostEnv();
    for (const k of KEYS) expect(env[k], k).toBeTruthy();
    expect(env.HTTPS_PROXY).toBe("http://127.0.0.1:7890");
    expect(env.https_proxy).toBe("http://127.0.0.1:7890");
    expect(env.NO_PROXY).toContain("github.com");
  });

  it("adds none while no proxy is set, and an inherited variable passes as today", () => {
    for (const k of KEYS) delete process.env[k];
    expect(KEYS.filter((k) => k in hostEnv())).toEqual([]);
    process.env.HTTPS_PROXY = "http://inherited.example:1";
    expect(hostEnv().HTTPS_PROXY).toBe("http://inherited.example:1");
  });
});
