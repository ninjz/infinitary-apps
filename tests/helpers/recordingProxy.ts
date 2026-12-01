import { createServer, request as httpRequest, type Server } from "node:http";
import { type AddressInfo, connect, type Socket } from "node:net";

export type Seen = { via: string; target: string };

/** A recording proxy: tunnels every CONNECT to one local upstream and notes what was asked for. */
export async function startRecordingProxy(
  upstreamPort: number,
): Promise<{ server: Server; seen: Seen[]; url: string }> {
  const seen: Seen[] = [];
  const server = createServer((req, res) => {
    const target = new URL(req.url ?? "");
    seen.push({ via: "forward", target: target.host });
    const onward = httpRequest(
      { host: "127.0.0.1", port: upstreamPort, path: target.pathname, method: req.method },
      (answer) => {
        res.writeHead(answer.statusCode ?? 502);
        answer.pipe(res);
      },
    );
    req.pipe(onward);
  });
  server.on("connect", (req, client: Socket, head) => {
    seen.push({ via: "connect", target: req.url ?? "" });
    const upstream = connect(upstreamPort, "127.0.0.1", () => {
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head.length) upstream.write(head);
      upstream.pipe(client);
      client.pipe(upstream);
    });
    upstream.on("error", () => client.destroy());
    client.on("error", () => upstream.destroy());
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, seen, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}
