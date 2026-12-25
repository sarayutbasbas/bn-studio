// One job per code. No URLs, grades or video data are persisted.
const { WebSocketServer, WebSocket } = require("ws");
const { randomBytes } = require("node:crypto");
const waiting = new Map();
const server = new WebSocketServer({
  port: 8080,
  perMessageDeflate: false,
  maxPayload: 262144,
  verifyClient: ({ origin, req }) => {
    try {
      const u = new URL(origin);
      return (
        (u.host === req.headers.host || origin === "https://bn-studio-three.vercel.app") &&
        (u.protocol === "https:" ||
          ["localhost", "127.0.0.1"].includes(u.hostname))
      );
    } catch {
      return false;
    }
  },
});
server.on("connection", (ws, req) => {
  if (server.clients.size > 32) return ws.close(1013);
  let code, peer, timer;
  const timeout = (ms) => {
    clearTimeout(timer);
    timer = setTimeout(() => ws.terminate(), ms);
  };
  timeout(10000);
  ws.on("error", () => ws.terminate());
  ws.on("close", () => {
    clearTimeout(timer);
    if (code && waiting.get(code) === ws) waiting.delete(code);
    if (peer) peer.close();
  });
  ws.pair = (other) => {
    peer = other;
    timeout(3600000);
    ws.send("paired");
  };
  ws.on("message", (buf, binary) => {
    if (peer) {
      if (peer.readyState !== WebSocket.OPEN) return ws.close();
      if (peer.bufferedAmount > 8388608) return ws.close(1013);
      peer.send(buf, { binary });
      return;
    }
    if (code || binary || buf.length > 32) return ws.close(1008);
    const msg = buf.toString();
    if (
      msg === "host" &&
      ["localhost", "127.0.0.1"].includes(new URL(req.headers.origin).hostname)
    ) {
      code = Array.from(
        randomBytes(16),
        (n) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[n % 32],
      ).join("");
      waiting.set(code, ws);
      timeout(600000);
      ws.send(code);
      return;
    }
    const host = waiting.get(msg);
    if (!host || host.readyState !== WebSocket.OPEN) return ws.close(1008);
    waiting.delete(msg);
    host.pair(ws);
    ws.pair(host);
  });
});
setInterval(() => {
  for (const ws of server.clients)
    if (ws.readyState === WebSocket.OPEN) ws.ping();
}, 25000);
