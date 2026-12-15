// DRUID Relay on Cloudflare Workers + one Durable Object (free plan).
// Same protocol as server.py: the first frame registers {"type":"register","room":"...","role":"windows"|"android"};
// after {"type":"registered"} every frame goes unchanged to the other role of the same room, or the sender gets
// {"type":"peer_offline"}. A second socket of the same role replaces the first (close 4004). Nothing is stored:
// the relay only sees end-to-end encrypted DRUID packets. Hibernation API: idle sockets cost nothing.

const VERSION = "DRUID Relay 2 (Cloudflare)";
const ROLES = ["windows", "android"];
const REGISTER_WITHIN_MS = 15000;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return Response.json({ service: "DRUID Relay", status: "OK", version: VERSION, time: Math.floor(Date.now() / 1000) });
    }
    if (url.pathname === "/") return new Response("DRUID Relay - ONLINE\n");
    if (url.pathname === "/relay") {
      if (request.headers.get("Upgrade") !== "websocket") return new Response("websocket expected", { status: 426 });
      // the room is only known from the first frame, so all rooms live in one object (a few dozen sockets)
      return env.RELAY.get(env.RELAY.idFromName("main")).fetch(request);
    }
    return new Response("not found", { status: 404 });
  },
};

export class Relay {
  constructor(state) {
    this.state = state;
  }

  async fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.state.acceptWebSocket(server);
    server.serializeAttachment({ at: Date.now() });
    this.dropUnregistered(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  sockets() {
    const out = [];
    for (const ws of this.state.getWebSockets()) {
      let a = null;
      try { a = ws.deserializeAttachment(); } catch (e) {}
      out.push([ws, a || {}]);
    }
    return out;
  }

  /** Sockets that never registered within 15 s are closed (done lazily on every new connection). */
  dropUnregistered(except) {
    const now = Date.now();
    for (const [ws, a] of this.sockets()) {
      if (ws !== except && !a.room && now - (a.at || 0) > REGISTER_WITHIN_MS) close(ws, 4000, "registration required");
    }
  }

  async webSocketMessage(ws, message) {
    const me = ws.deserializeAttachment() || {};
    if (!me.room) {
      let reg = null;
      try { reg = typeof message === "string" ? JSON.parse(message) : null; } catch (e) {}
      if (!reg) return close(ws, 4001, "bad registration");
      const room = String(reg.room || "").trim();
      const role = String(reg.role || "").trim().toLowerCase();
      if (reg.type !== "register" || !room || room.length > 128 || !ROLES.includes(role)) {
        return close(ws, 4002, "bad registration");
      }
      for (const [other, a] of this.sockets()) {
        if (other !== ws && a.room === room && a.role === role) close(other, 4004, "replaced");
      }
      ws.serializeAttachment({ at: me.at || Date.now(), room, role });
      ws.send(JSON.stringify({ type: "registered", role }));
      return;
    }
    const peerRole = me.role === "windows" ? "android" : "windows";
    for (const [other, a] of this.sockets()) {
      if (other !== ws && a.room === me.room && a.role === peerRole) {
        try {
          other.send(message);
          return;
        } catch (e) {
          break;
        }
      }
    }
    ws.send(JSON.stringify({ type: "peer_offline" }));
  }

  async webSocketClose(ws, code) {
    close(ws, code === 1005 ? 1000 : code, "closed");
  }

  async webSocketError(ws) {
    close(ws, 1011, "error");
  }
}

function close(ws, code, reason) {
  try { ws.close(code, reason); } catch (e) {}
}
