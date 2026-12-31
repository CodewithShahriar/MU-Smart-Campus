const http = require("node:http");

function createRouteServer(routeMap) {
  return http.createServer(async (incoming, outgoing) => {
    try {
      const route = routeMap[incoming.url.split("?")[0]];
      const handler = route?.options?.server?.handlers?.[incoming.method];
      if (!handler) {
        outgoing.writeHead(404, { "content-type": "application/json" });
        outgoing.end(JSON.stringify({ error: "Not found" }));
        return;
      }

      const chunks = [];
      for await (const chunk of incoming) chunks.push(chunk);
      const body = Buffer.concat(chunks);
      const request = new Request(`http://${incoming.headers.host}${incoming.url}`, {
        method: incoming.method,
        headers: incoming.headers,
        ...(body.length ? { body, duplex: "half" } : {}),
      });
      const response = await handler({ request });
      outgoing.writeHead(response.status, Object.fromEntries(response.headers.entries()));
      outgoing.end(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      console.error("Route integration harness failed", error);
      outgoing.writeHead(500, { "content-type": "application/json" });
      outgoing.end(JSON.stringify({ error: error instanceof Error ? error.message : "Test harness error" }));
    }
  });
}

module.exports = { createRouteServer };
