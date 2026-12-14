// Eisenkiel Online: Räume mit Code. Der Server leitet nur Nachrichten weiter.
import SPIEL from './index.html';

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === '/' || u.pathname === '/index.html') return new Response(SPIEL, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (u.pathname !== '/ws') return new Response('Nicht gefunden', { status: 404 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket erwartet', { status: 426 });
    const code = (u.searchParams.get('raum') || '').toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(code)) return new Response('Ungültiger Code', { status: 400 });
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(req);
  }
};
export class Room {
  constructor() { this.p = new Map(); this.max = 2; }
  async fetch(req) {
    const u = new URL(req.url), neu = u.searchParams.get('neu') === '1';
    const [client, ws] = Object.values(new WebSocketPair());
    ws.accept();
    const nein = text => { ws.send(JSON.stringify({ t: 'error', text })); ws.close(1000); return new Response(null, { status: 101, webSocket: client }); };
    if (neu && this.p.size) return nein('Code schon vergeben, bitte nochmal erstellen.');
    if (!neu && !this.p.has(0)) return nein('Diesen Raum gibt es nicht.');
    if (!neu && this.p.size >= this.max) return nein('Der Raum ist voll.');
    if (neu) this.max = u.searchParams.get('n') === '8' ? 8 : 2;
    let id = 0; while (this.p.has(id)) id++;
    this.p.set(id, ws);
    const send = (to, o) => { try { this.p.get(to)?.send(JSON.stringify(o)); } catch (e) {} };
    send(id, { t: 'welcome', id, n: this.max });
    if (id) send(0, { t: 'join', id });
    ws.addEventListener('message', e => {
      if (typeof e.data !== 'string' || e.data.length > 100000) return;
      let m; try { m = JSON.parse(e.data); } catch (x) { return; }
      if (id) { m.from = id; send(0, m); }
      else for (const k of this.p.keys()) if (k && (m.to === undefined || m.to === k)) send(k, m);
    });
    const weg = () => {
      if (this.p.get(id) !== ws) return;
      this.p.delete(id);
      if (id) send(0, { t: 'leave', id });
      else { for (const s of this.p.values()) { try { s.send(JSON.stringify({ t: 'error', text: 'Der Ersteller hat den Raum verlassen.' })); s.close(1000); } catch (e) {} } this.p.clear(); }
    };
    ws.addEventListener('close', weg); ws.addEventListener('error', weg);
    return new Response(null, { status: 101, webSocket: client });
  }
}
