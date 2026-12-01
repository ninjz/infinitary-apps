import { z } from "zod";
import * as m from "./i18n/messages.generated.ts";

/**
 * The proxy setting (docs/proxy.md): one address of an HTTP or HTTPS proxy and
 * the names that skip it, kept for this computer. Empty means every request
 * connects directly, as it always has.
 *
 * Pure: words in, a checked value or a reason out. The core, the preload and
 * the window all read the same rules.
 */

export const proxySettingSchema = z.object({
  /** The proxy's origin as `http://host:port`, or "" for none. */
  address: z.string().max(2_048),
  /** Names (`github.com`) and dot-prefixed suffixes (`.corp.example`) that skip the proxy. */
  skip: z.array(z.string().min(1).max(253)).max(200),
});
export type ProxySetting = z.infer<typeof proxySettingSchema>;

export const NO_PROXY_SETTING: ProxySetting = { address: "", skip: [] };

export const proxyChangeSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), setting: proxySettingSchema }),
  z.object({ ok: z.literal(false), text: z.string() }),
]);
export type ProxyChange = z.infer<typeof proxyChangeSchema>;

/** How a Check ended: it reached the first mate's provider, or why it did not. */
export const proxyCheckSchema = z.object({
  outcome: z.enum(["direct", "reached", "refused", "no-answer", "not-http"]),
  text: z.string(),
});
export type ProxyCheck = z.infer<typeof proxyCheckSchema>;

export type ProxyAddress = { ok: true; address: string } | { ok: false; text: string };

/** What the setting takes: `http://host:port`, `https://host:port`, or a bare `host:port` read as http. */
export function parseProxyAddress(input: string): ProxyAddress {
  const text = input.trim();
  if (text === "") return { ok: true, address: "" };
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(text)?.[1]?.toLowerCase();
  if (scheme && scheme !== "http" && scheme !== "https") {
    return {
      ok: false,
      text: scheme.startsWith("socks") ? m.networkErrSocks() : m.networkErrScheme({ scheme }),
    };
  }
  let url: URL;
  try {
    url = new URL(scheme ? text : `http://${text}`);
  } catch {
    return { ok: false, text: m.networkErrAddress({ text }) };
  }
  if (url.username || url.password) {
    return { ok: false, text: m.networkErrCredentials() };
  }
  if ((url.pathname !== "/" && url.pathname !== "") || url.search || url.hash) {
    return { ok: false, text: m.networkErrPath() };
  }
  if (!url.hostname) {
    return { ok: false, text: m.networkErrAddress({ text }) };
  }
  return { ok: true, address: `${url.protocol}//${url.host}` };
}

/** 4 for a dotted address, 6 for a colon address, 0 for a name; the shared code runs in the window too, so it never imports `node:net`. */
function isIP(host: string): 0 | 4 | 6 {
  if (ipv4Parts(host)) return 4;
  return host.includes(":") && /^[0-9a-f:.]+$/.test(host) ? 6 : 0;
}

const LABEL = /^[a-z0-9_-]{1,63}$/;

/** One skip entry as kept: lower case, `*.x` as `.x`, no trailing dot; or why it is not one. */
export function normalizeSkipEntry(
  input: string,
): { ok: true; entry: string } | { ok: false; text: string } {
  let text = input.trim().toLowerCase();
  if (text.includes("://")) {
    try {
      text = new URL(text).hostname;
    } catch {
      return { ok: false, text: m.networkErrName({ name: input.trim() }) };
    }
  }
  if (text.startsWith("*.")) text = text.slice(1);
  text = text.replace(/\.$/, "");
  const bare = text.replace(/^\[|\]$/g, "");
  if (isIP(bare)) return { ok: true, entry: bare };
  const labels = (text.startsWith(".") ? text.slice(1) : text).split(".");
  if (text === "" || text.length > 253 || !labels.every((label) => LABEL.test(label))) {
    return { ok: false, text: m.networkErrName({ name: input.trim() }) };
  }
  return { ok: true, entry: text };
}

/** The list as typed, separated by commas, spaces or lines. */
export function parseSkipList(
  input: string,
): { ok: true; skip: string[] } | { ok: false; text: string } {
  const skip: string[] = [];
  for (const part of input.split(/[\s,;]+/)) {
    if (part === "") continue;
    const checked = normalizeSkipEntry(part);
    if (!checked.ok) return checked;
    if (!skip.includes(checked.entry)) skip.push(checked.entry);
  }
  return skip.length > 200 ? { ok: false, text: m.networkErrTooMany() } : { ok: true, skip };
}

/** Checks a whole setting from the two fields the window shows. */
export function parseProxySetting(address: string, skip: string): ProxyChange {
  const checkedAddress = parseProxyAddress(address);
  if (!checkedAddress.ok) return checkedAddress;
  const checkedSkip = parseSkipList(skip);
  if (!checkedSkip.ok) return checkedSkip;
  return { ok: true, setting: { address: checkedAddress.address, skip: checkedSkip.skip } };
}

function ipv4Parts(host: string): number[] | undefined {
  const parts = host.split(".");
  if (parts.length !== 4) return undefined;
  const numbers = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : Number.NaN));
  return numbers.every((n) => n >= 0 && n <= 255) ? numbers : undefined;
}

function isLocalIpv4([a = -1, b = -1]: number[]): boolean {
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

/**
 * Whether a host is on this computer or a private network: loopback,
 * private, link-local and carrier-grade NAT addresses, `localhost` and
 * `.local` names. These never go through a proxy, whatever the setting says.
 */
export function isLocalHost(hostname: string): boolean {
  const host = hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return true;
  const v4 = ipv4Parts(host);
  if (v4) return isLocalIpv4(v4);
  if (isIP(host) !== 6) return false;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(host)?.[1];
  if (mapped) {
    const parts = ipv4Parts(mapped);
    return parts ? isLocalIpv4(parts) : false;
  }
  const first = Number.parseInt(host.split(":")[0] || "0", 16);
  return (
    host === "::" || host === "::1" || (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80
  );
}

/** Whether a request to `hostname` skips the proxy: a local host, or one the person's list names. */
export function skipsProxy(hostname: string, skip: readonly string[]): boolean {
  if (isLocalHost(hostname)) return true;
  const host = hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
  return skip.some((entry) => (entry.startsWith(".") ? host.endsWith(entry) : host === entry));
}

/** The list a child program's `NO_PROXY` reads: the always-direct hosts, then the person's. */
export function noProxyList(skip: readonly string[]): string {
  return [
    "localhost",
    "127.0.0.1",
    "::1",
    ".local",
    "10.0.0.0/8",
    "172.16.0.0/12",
    "192.168.0.0/16",
    "169.254.0.0/16",
    "100.64.0.0/10",
    ...skip,
  ].join(",");
}

/** The variables every program the app starts reads when a proxy is set; none when it is not. */
export function proxyEnvOf(setting: ProxySetting): Record<string, string> {
  if (setting.address === "") return {};
  const noProxy = noProxyList(setting.skip);
  return {
    HTTPS_PROXY: setting.address,
    HTTP_PROXY: setting.address,
    NO_PROXY: noProxy,
    https_proxy: setting.address,
    http_proxy: setting.address,
    no_proxy: noProxy,
  };
}

/** Chromium's bypass rules for the same list (`session.setProxy`). */
export function chromiumBypassRules(skip: readonly string[]): string {
  return [
    "<local>",
    "*.local",
    "127.0.0.0/8",
    "10.0.0.0/8",
    "172.16.0.0/12",
    "192.168.0.0/16",
    "169.254.0.0/16",
    "100.64.0.0/10",
    "[::1]",
    ...skip.map((entry) => (entry.startsWith(".") ? `*${entry}` : entry)),
  ].join(",");
}
