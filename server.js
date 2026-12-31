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
const rooms = new Map(); // kod -> bekleyen oda sahibi
const ctl = (ws, o) => { if (ws.readyState === 1) ws.send("\u0001" + JSON.stringify(o)); };

wss.on("connection", (ws) => {
  try { ws._socket.setNoDelay(true); } catch (e) {}
  ws.alive = true; ws.peer = null; ws.room = null;
  ws.on("pong", () => { ws.alive = true; });
  ws.on("message", (data, isBinary) => {
    const text = isBinary ? data : data.toString();
    if (ws.peer) { if (ws.peer.readyState === 1) ws.peer.send(text); return; }
    let m; try { m = JSON.parse(text); } catch (e) { return; }
    if (m.c === "host" && !ws.room) {
      let code, n = 0;
      do { code = String(100000 + Math.floor(Math.random() * 900000)); } while (rooms.has(code) && ++n < 50);
      rooms.set(code, ws); ws.room = code;
      ctl(ws, { c: "room", code });
    } else if (m.c === "join") {
      const host = rooms.get(String(m.code || ""));
      if (!host || host.readyState !== 1 || host.peer) { ctl(ws, { c: "err", m: "Bu kodla oda bulunamadı (kod yanlış ya da oda kapanmış)." }); return; }
      rooms.delete(host.room); host.room = null;
      host.peer = ws; ws.peer = host;
      ctl(host, { c: "paired" }); ctl(ws, { c: "paired" });
    }
  });
  ws.on("close", () => {
    if (ws.room) rooms.delete(ws.room);
    if (ws.peer) { const p = ws.peer; ws.peer = null; p.peer = null; try { p.close(); } catch (e) {} }
  });
  ws.on("error", () => {});
});

// bağlantısı kopmuş kalan soketleri temizle ve proxy'lerin boşta kesmemesi için ping at
setInterval(() => {
  wss.clients.forEach((ws) => { if (!ws.alive) { ws.terminate(); return; } ws.alive = false; try { ws.ping(); } catch (e) {} });
}, 25000);

server.listen(PORT, () => console.log("Paladins.io http://localhost:" + PORT));
