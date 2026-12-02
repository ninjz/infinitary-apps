# The proxy setting

Settings → General → Network holds one HTTP or HTTPS proxy address and a list of names that skip it, kept with the first mate's settings (`src/shared/proxy.ts`), so a home move carries it to the new computer along with the rest.
Empty means every request connects directly, as it always has; with no address the app's windows keep the system's own proxy mode and programs it starts keep the variables they inherit.

## What the setting takes

- `http://host:port` or `https://host:port`; a bare `host:port` is read as `http://`.
- SOCKS, PAC files, other schemes, a path and credentials in the address are refused with a sentence.
- The skip list holds names (`github.com`) and dot-prefixed suffixes (`.corp.example`); `*.x` is kept as `.x`.

## Always direct

Loopback, private, link-local and carrier-grade NAT addresses, `localhost` and `.local` names never use the proxy, whatever the list says (`isLocalHost`, `skipsProxy`).

## Where it applies

- The main process: `ProxyService` (`src/core/network/proxyService.ts`) installs one global undici dispatcher, `ProxyRouter`, that carries every fetch and WebSocket and sends a request direct when `skipsProxy` says so.
  It is the same undici copy Pi uses, installed once with `undici.install()`; it switches on save.
- Programs the app starts: `hostEnv()` adds `HTTPS_PROXY`, `HTTP_PROXY`, `NO_PROXY` and the lowercase forms only while a proxy is set, and the person's proxy replaces an inherited one.
  `NO_PROXY` lists the private ranges as CIDR blocks; a program that ignores CIDR notation may still send a private address through the proxy.
- The app's windows and the update download: `host.applyNetworkProxy` sets Chromium's fixed servers and bypass rules, or its system mode when empty, on the default session and on the updater's own download session.
- The first mate: its next turn uses the proxy; an idle first-mate client is replaced on save; a running turn, or a client still opening, is replaced at the next idle boundary.
  A running crewmate switches at its next start.

## Check

Check opens one TLS connection through the proxy to the first mate's provider and sends no sign-in (`src/core/network/proxyCheck.ts`).
It reports reached, refused, no answer, or not HTTP (with the other scheme suggested).

## The first mate's entry

The `proxy-set` action (`src/shared/proxyActions.ts`) offers the app's own card; only the captain's click saves.

## Not covered

The custom API transport, Bedrock, MCP guarded fetch, public page reads, the task browser and device connections keep their own paths; SOCKS, PAC, proxy sign-in and a proxy on other computers are not supported.
