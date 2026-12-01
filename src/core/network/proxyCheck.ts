import { connect as netConnect, type Socket } from "node:net";
import { connect as tlsConnect } from "node:tls";
import * as m from "@shared/i18n/messages.generated";
import type { ProxyCheck } from "@shared/proxy";

/**
 * Check (docs/proxy.md, "Check"): one TLS connection to `target` through the
 * proxy, sending no sign-in and no request. It reports in the words a person
 * reads, never a code.
 */

export const CHECK_TIMEOUT_MS = 8_000;

type Reading =
  | { kind: "status"; status: number; socket: Socket }
  | { kind: "not-http" }
  | { kind: "no-answer"; why: string };

function readConnectAnswer(proxy: URL, target: string, timeoutMs: number): Promise<Reading> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (reading: Reading, socket?: Socket) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (reading.kind !== "status") socket?.destroy();
      resolve(reading);
    };
    const port = Number(proxy.port || (proxy.protocol === "https:" ? 443 : 80));
    const host = proxy.hostname.replace(/^\[|\]$/g, "");
    const socket: Socket =
      proxy.protocol === "https:"
        ? tlsConnect({ host, port, servername: host })
        : netConnect({ host, port });
    const timer = setTimeout(
      () => finish({ kind: "no-answer", why: "timeout" }, socket),
      timeoutMs,
    );
    const ready = proxy.protocol === "https:" ? "secureConnect" : "connect";
    socket.once(ready, () => {
      // i18n-exempt: the proxy protocol's request line, never shown
      socket.write(`CONNECT ${target}:443 HTTP/1.1\r\nHost: ${target}:443\r\n\r\n`);
    });
    let head = "";
    socket.on("data", (chunk) => {
      head += chunk.toString("latin1");
      if (!head.includes("\r\n")) {
        if (head.length > 12) finish({ kind: "not-http" }, socket);
        return;
      }
      const status = /^HTTP\/1\.[01] (\d{3})/.exec(head)?.[1];
      if (!status) return finish({ kind: "not-http" }, socket);
      if (head.includes("\r\n\r\n")) {
        socket.removeAllListeners("data");
        finish({ kind: "status", status: Number(status), socket });
      }
    });
    socket.once("error", (error: NodeJS.ErrnoException) => {
      // A TLS handshake the proxy answered in plain text, or a plain-text
      // proxy asked for TLS, is the wrong scheme rather than a silent proxy.
      const wrong =
        error.code === "EPROTO" || /wrong version|packet length|SSL routines/i.test(error.message);
      finish(
        wrong ? { kind: "not-http" } : { kind: "no-answer", why: error.code ?? error.message },
        socket,
      );
    });
    // A server that answers in bytes that never became an HTTP line (a TLS
    // alert to a plain request) is the wrong scheme, not a silent proxy.
    socket.once("close", () =>
      finish(head === "" ? { kind: "no-answer", why: "closed" } : { kind: "not-http" }, socket),
    );
  });
}

export async function checkProxy(
  address: string,
  target: string,
  timeoutMs = CHECK_TIMEOUT_MS,
): Promise<ProxyCheck> {
  if (address === "") {
    return { outcome: "direct", text: m.networkCheckDirect() };
  }
  const proxy = new URL(address);
  const reading = await readConnectAnswer(proxy, target, timeoutMs);
  if (reading.kind === "not-http") {
    const suggest = `${proxy.protocol === "https:" ? "http" : "https"}://${proxy.host}`;
    return {
      outcome: "not-http",
      text:
        proxy.protocol === "https:"
          ? m.networkCheckNotHttpTls({ suggest })
          : m.networkCheckNotHttpPlain({ suggest }),
    };
  }
  if (reading.kind === "no-answer") {
    return {
      outcome: "no-answer",
      text: m.networkCheckNoAnswer({ host: proxy.host }),
    };
  }
  if (reading.status !== 200) {
    return {
      outcome: "refused",
      text: m.networkCheckRefused({ target, status: String(reading.status) }),
    };
  }
  return await new Promise<ProxyCheck>((resolve) => {
    const { socket } = reading;
    const timer = setTimeout(() => {
      socket.destroy();
      resolve({ outcome: "no-answer", text: m.networkCheckNoAnswerTarget({ target }) });
    }, timeoutMs);
    const secure = tlsConnect({ socket, servername: target });
    secure.once("secureConnect", () => {
      clearTimeout(timer);
      secure.destroy();
      resolve({ outcome: "reached", text: m.networkCheckReached({ target }) });
    });
    secure.once("error", () => {
      clearTimeout(timer);
      secure.destroy();
      resolve({ outcome: "no-answer", text: m.networkCheckNoAnswerTarget({ target }) });
    });
  });
}
