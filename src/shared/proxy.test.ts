import { describe, expect, it } from "vitest";
import {
  chromiumBypassRules,
  isLocalHost,
  parseProxyAddress,
  parseProxySetting,
  parseSkipList,
  proxyEnvOf,
  skipsProxy,
} from "./proxy";

// Intent: the captain's INA-4 answer "http-only": an http(s) address only, a bare host:port read as http.
describe("parseProxyAddress", () => {
  it("keeps an http or https origin and reads a bare host:port as http", () => {
    expect(parseProxyAddress("http://127.0.0.1:7890")).toEqual({
      ok: true,
      address: "http://127.0.0.1:7890",
    });
    expect(parseProxyAddress(" https://proxy.corp.example:8443/ ")).toEqual({
      ok: true,
      address: "https://proxy.corp.example:8443",
    });
    expect(parseProxyAddress("proxy.corp.example:3128")).toEqual({
      ok: true,
      address: "http://proxy.corp.example:3128",
    });
  });

  it("reads empty as no proxy, which connects directly", () => {
    expect(parseProxyAddress("   ")).toEqual({ ok: true, address: "" });
  });

  it.each([
    ["socks5://127.0.0.1:1080"],
    ["socks4://127.0.0.1:1080"],
    ["ftp://proxy.example:21"],
    ["http://user:secret@proxy.example:8080"],
    ["http://proxy.example:8080/pac.js"],
    ["http://"],
  ])("refuses %s with a sentence", (input) => {
    const answer = parseProxyAddress(input);
    expect(answer.ok).toBe(false);
    if (!answer.ok) expect(answer.text.length).toBeGreaterThan(10);
  });
});

describe("parseSkipList", () => {
  it("lower-cases, turns *.x into .x, drops duplicates and splits on commas, spaces and lines", () => {
    expect(parseSkipList("GitHub.com, *.Corp.Example\n.corp.example 10.1.2.3")).toEqual({
      ok: true,
      skip: ["github.com", ".corp.example", "10.1.2.3"],
    });
  });

  it("refuses a name that is not a host", () => {
    expect(parseSkipList("good.example bad name!").ok).toBe(false);
    expect(parseSkipList("a/b").ok).toBe(false);
  });

  it("refuses more than 200 entries", () => {
    const many = Array.from({ length: 201 }, (_, i) => `h${i}.example`).join(" ");
    expect(parseSkipList(many).ok).toBe(false);
  });
});

describe("parseProxySetting", () => {
  it("returns the checked pair, or the first refusal", () => {
    expect(parseProxySetting("127.0.0.1:7890", "github.com")).toEqual({
      ok: true,
      setting: { address: "http://127.0.0.1:7890", skip: ["github.com"] },
    });
    expect(parseProxySetting("socks5://x:1", "").ok).toBe(false);
    expect(parseProxySetting("127.0.0.1:1", "bad!name").ok).toBe(false);
  });
});

// Intent (INA-4, "Bypass, always direct"): loopback, private, link-local, CGNAT and .local never use the proxy.
describe("the bypass decision", () => {
  it.each([
    "localhost",
    "127.0.0.1",
    "127.8.8.8",
    "10.0.0.5",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "100.127.255.255",
    "::1",
    "[::1]",
    "fd00::1",
    "fe80::1",
    "::ffff:10.0.0.1",
    "printer.local",
  ])("%s is always direct", (host) => {
    expect(isLocalHost(host)).toBe(true);
    expect(skipsProxy(host, [])).toBe(true);
  });

  it.each([
    "api.anthropic.com",
    "8.8.8.8",
    "172.32.0.1",
    "100.128.0.1",
    "192.169.0.1",
    "2606:4700::1",
  ])("%s uses the proxy", (host) => {
    expect(skipsProxy(host, [])).toBe(false);
  });

  it("honors the person's names and suffixes, and a suffix is not a substring", () => {
    const skip = ["github.com", ".corp.example"];
    expect(skipsProxy("github.com", skip)).toBe(true);
    expect(skipsProxy("api.github.com", skip)).toBe(false);
    expect(skipsProxy("git.corp.example", skip)).toBe(true);
    expect(skipsProxy("notcorp.example", skip)).toBe(false);
  });
});

describe("what other programs and the host session are told", () => {
  it("carries the six variables only when an address is set", () => {
    expect(proxyEnvOf({ address: "", skip: [] })).toEqual({});
    const env = proxyEnvOf({ address: "http://p.example:8080", skip: ["github.com"] });
    expect(Object.keys(env).sort()).toEqual(
      ["HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "https_proxy", "http_proxy", "no_proxy"].sort(),
    );
    expect(env.HTTPS_PROXY).toBe("http://p.example:8080");
    expect(env.no_proxy?.split(",")).toEqual(
      expect.arrayContaining(["localhost", "10.0.0.0/8", "github.com"]),
    );
  });

  it("gives Chromium the same always-direct ranges and the person's suffixes as wildcards", () => {
    const rules = chromiumBypassRules(["github.com", ".corp.example"]).split(",");
    expect(rules).toEqual(
      expect.arrayContaining(["127.0.0.0/8", "192.168.0.0/16", "github.com", "*.corp.example"]),
    );
  });
});
