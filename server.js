// Paladins.io: oyun sayfasını sunar ve 6 haneli oda koduyla iki oyuncuyu eşleştirip mesajları birbirine aktarır.
const http = require("http"), fs = require("fs"), path = require("path");
const { WebSocketServer } = require("ws");
const PORT = process.env.PORT || 3000;
const page = path.join(__dirname, "public", "index.html");

const server = http.createServer((req, res) => {
  if (req.url === "/health") { res.writeHead(200); res.end("ok"); return; }
  if (req.url === "/version") {
    let info = { dosya: page, var: fs.existsSync(page) };
    try { const t = fs.readFileSync(page, "utf8"); const st = fs.statSync(page); info.boyut = st.size; info.surum_yazisi_var = t.includes("v30.12-itme"); info.degisme = st.mtime; } catch (e) { info.hata = String(e); }
    try { info.klasor = fs.readdirSync(__dirname); } catch (e) {}
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" }); res.end(JSON.stringify(info, null, 2)); return;
  }
  fs.readFile(page, (err, data) => {
    if (err) { res.writeHead(500); res.end("index.html yok"); return; }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 64 * 1024 });
const rooms = new Map(); // kod -> { cap, members: [ws], started }
const ctl = (ws, o) => { if (ws.readyState === 1) ws.send("\u0001" + JSON.stringify(o)); };
const lobby = (r) => r.members.forEach((m) => ctl(m, { c: "lobby", n: r.members.length, cap: r.cap }));

wss.on("connection", (ws) => {
  try { ws._socket.setNoDelay(true); } catch (e) {}
  ws.alive = true; ws.rm = null; ws.slot = -1;
  ws.on("pong", () => { ws.alive = true; });
  ws.on("message", (data, isBinary) => {
    const text = isBinary ? data : data.toString();
    const r = ws.rm;
    if (r && r.started) {
      // oyun başladıktan sonra mesajlar odadaki diğer herkese, gönderenin numarasıyla ("2|{...}") iletilir
      const msg = ws.slot + "|" + text;
      for (const o of r.members) if (o !== ws && o.readyState === 1) o.send(msg);
      return;
    }
    let m; try { m = JSON.parse(text); } catch (e) { return; }
    if (m.c === "host" && !ws.rm) {
      let code, n = 0;
      do { code = String(100000 + Math.floor(Math.random() * 900000)); } while (rooms.has(code) && ++n < 50);
      const room = { code, cap: m.cap === 4 ? 4 : 2, members: [ws], started: false };
      rooms.set(code, room); ws.rm = room;
      ctl(ws, { c: "room", code, cap: room.cap });
      lobby(room);
    } else if (m.c === "join" && !ws.rm) {
      const room = rooms.get(String(m.code || ""));
      if (!room || room.started || room.members.length >= room.cap) { ctl(ws, { c: "err", m: "Bu kodla oda bulunamadı (kod yanlış, oda dolu ya da kapanmış)." }); return; }
      room.members.push(ws); ws.rm = room;
      lobby(room);
      if (room.members.length === room.cap) {
        room.started = true; rooms.delete(room.code);
        room.members.forEach((o, i) => { o.slot = i; ctl(o, { c: "paired", id: i, cap: room.cap }); });
      }
    }
  });
  ws.on("close", () => {
    const r = ws.rm; if (!r) return;
    r.members = r.members.filter((o) => o !== ws);
    if (!r.members.length) { rooms.delete(r.code); return; }
    if (r.started) r.members.forEach((o) => ctl(o, { c: "left", id: ws.slot }));
    else lobby(r);
  });
  ws.on("error", () => {});
});

// bağlantısı kopmuş kalan soketleri temizle ve proxy'lerin boşta kesmemesi için ping at
setInterval(() => {
  wss.clients.forEach((ws) => { if (!ws.alive) { ws.terminate(); return; } ws.alive = false; try { ws.ping(); } catch (e) {} });
}, 25000);

server.listen(PORT, () => console.log("Paladins.io http://localhost:" + PORT));
