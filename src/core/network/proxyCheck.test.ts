import { createServer, type Server } from "node:http";
import {
  type AddressInfo,
  createServer as createNet,
  type Server as NetServer,
  type Socket,
} from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { checkProxy } from "./proxyCheck";

// Intent (issue #254, "Check"): one connection through the proxy says refused, no answer, or not HTTP (with the
// other scheme suggested); no proxy says it connects directly. A reply of reached needs the real provider.
const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

async function listen(server: Server | NetServer): Promise<number> {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const sockets = new Set<Socket>();
  server.on("connection", (socket: Socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });
  closers.push(
    () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  );
  return (server.address() as AddressInfo).port;
}

describe("checkProxy", () => {
  it("says no proxy is set when the address is empty", async () => {
    expect((await checkProxy("", "api.example")).outcome).toBe("direct");
  });

  it("reports a proxy that answers CONNECT with a refusal, naming the status", async () => {
    const server = createServer();
    server.on("connect", (_req, socket) => {
      socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
    });
    const port = await listen(server);
    const answer = await checkProxy(`http://127.0.0.1:${port}`, "api.example", 2_000);
    expect(answer.outcome).toBe("refused");
    expect(answer.text).toContain("403");
  });

  it("reports nothing answering where nothing listens", async () => {
    const answer = await checkProxy("http://127.0.0.1:9", "api.example", 2_000);
    expect(answer.outcome).toBe("no-answer");
  });

  it("reports a silent address as no answer after the time limit", async () => {
    const port = await listen(createNet(() => undefined));
    const answer = await checkProxy(`http://127.0.0.1:${port}`, "api.example", 300);
    expect(answer.outcome).toBe("no-answer");
  });

  it("suggests https when a plain address answers in something that is not HTTP", async () => {
    const port = await listen(
      createNet((socket) => {
        socket.on("data", () => socket.end("\x15\x03\x01\x00\x02\x02\x46"));
      }),
    );
    const answer = await checkProxy(`http://127.0.0.1:${port}`, "api.example", 2_000);
    expect(answer.outcome).toBe("not-http");
    expect(answer.text).toContain(`https://127.0.0.1:${port}`);
  });

  it("suggests http when an https address does not speak TLS", async () => {
    const port = await listen(
      createNet((socket) => {
        socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
      }),
    );
    const answer = await checkProxy(`https://127.0.0.1:${port}`, "api.example", 2_000);
    expect(answer.outcome).toBe("not-http");
    expect(answer.text).toContain(`http://127.0.0.1:${port}`);
  });
});
