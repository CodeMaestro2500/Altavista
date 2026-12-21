"""Servidor local (so 127.0.0.1): /saude, /cam/<id>.mjpg, /eventos (SSE), POST /rosto, DELETE /rosto/<id>.
CORS restrito as origens do ALTAVISTA + Private Network Access."""
import json
import logging
import queue
import re
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

log = logging.getLogger("ponte.http")


def origem_permitida(origem, padroes):
    if not origem:
        return False
    u = urlparse(origem)
    if u.path not in ("", "/") or u.query or u.username or not u.hostname:
        return False
    host = u.hostname.lower()
    porta = (":%d" % u.port) if u.port else ""
    for p in padroes:
        pu = urlparse(p)
        if pu.scheme != u.scheme:
            continue
        rx = "^" + re.escape(pu.netloc.lower()).replace(r"\*", "[a-z0-9-]+") + "$"
        if re.match(rx, host + porta):
            return True
    return False


class Difusor:
    """SSE: cada cliente tem sua fila."""

    def __init__(self):
        self.clientes, self.lock = set(), threading.Lock()

    def entrar(self):
        q = queue.Queue(maxsize=200)
        with self.lock:
            self.clientes.add(q)
        return q

    def sair(self, q):
        with self.lock:
            self.clientes.discard(q)

    def publicar(self, evento, dados):
        msg = "event: %s\ndata: %s\n\n" % (evento, json.dumps(dados, ensure_ascii=False))
        with self.lock:
            for q in list(self.clientes):
                try:
                    q.put_nowait(msg)
                except queue.Full:
                    pass


def criar_servidor(app, porta, origens, host="127.0.0.1"):
    if host != "127.0.0.1":
        raise ValueError("a ponte so escuta em 127.0.0.1")

    class H(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"
        server_version = "PontePortaria"

        def log_message(self, fmt, *a):
            log.debug("%s %s", self.address_string(), fmt % a)

        def _origem(self):
            o = self.headers.get("Origin")
            return o, (o is not None and origem_permitida(o, origens))

        def _cors(self):
            o, ok = self._origem()
            if ok:
                self.send_header("Access-Control-Allow-Origin", o)
                self.send_header("Vary", "Origin")

        def _json(self, cod, obj):
            b = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            self.send_response(cod)
            self._cors()
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(b)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(b)

        def _barrar(self):
            o, ok = self._origem()
            if o is not None and not ok:
                log.warning("Origem recusada: %s", o)
                self._json(403, {"ok": False, "erro": "origem"})
                return True
            return False

        def do_OPTIONS(self):
            o, ok = self._origem()
            if not ok:
                self.send_response(403); self.send_header("Content-Length", "0"); self.end_headers()
                return
            self.send_response(204)
            self._cors()
            self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Access-Control-Max-Age", "600")
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_GET(self):
            if self._barrar():
                return
            p = urlparse(self.path).path
            if p == "/saude":
                return self._json(200, app.saude())
            if p == "/eventos":
                return self._sse()
            m = re.match(r"^/cam/([A-Za-z0-9_-]{1,20})\.mjpg$", p)
            if m:
                return self._mjpeg(m.group(1))
            self._json(404, {"ok": False, "erro": "nao encontrado"})

        def _corpo(self):
            n = int(self.headers.get("Content-Length") or 0)
            if n > 8 * 1024 * 1024:
                raise ValueError("corpo grande demais")
            return json.loads(self.rfile.read(n) or b"{}")

        def do_POST(self):
            if self._barrar():
                return
            if urlparse(self.path).path != "/rosto":
                return self._json(404, {"ok": False, "erro": "nao encontrado"})
            # exige JSON: um site qualquer nao consegue mandar sem preflight (que barramos)
            if not (self.headers.get("Content-Type") or "").startswith("application/json"):
                return self._json(415, {"ok": False, "erro": "use application/json"})
            try:
                corpo = self._corpo()
            except Exception:
                return self._json(400, {"ok": False, "erro": "json invalido"})
            cod, r = app.cadastrar_rosto(corpo)
            self._json(cod, r)

        def do_DELETE(self):
            if self._barrar():
                return
            m = re.match(r"^/rosto/(MR-\d{1,8})$", urlparse(self.path).path)
            if not m:
                return self._json(404, {"ok": False, "erro": "nao encontrado"})
            self._json(200, {"ok": True, "apagado": app.apagar_rosto(m.group(1), "tela")})

        def _sse(self):
            q = app.difusor.entrar()
            try:
                self.send_response(200)
                self._cors()
                self.send_header("Content-Type", "text/event-stream; charset=utf-8")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Connection", "keep-alive")
                self.end_headers()
                self.wfile.write(b"retry: 3000\n: ponte conectada\n\n"); self.wfile.flush()
                while not app.parando.is_set():
                    try:
                        msg = q.get(timeout=15)
                    except queue.Empty:
                        msg = ": ping\n\n"
                    self.wfile.write(msg.encode("utf-8")); self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError, OSError):
                pass
            finally:
                app.difusor.sair(q)
                self.close_connection = True

        def _mjpeg(self, cid):
            cam = app.cameras.get(cid)
            if not cam:
                return self._json(404, {"ok": False, "erro": "camera"})
            import cv2
            bd = "quadro"
            try:
                self.send_response(200)
                self._cors()
                self.send_header("Content-Type", "multipart/x-mixed-replace; boundary=" + bd)
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                while not app.parando.is_set():
                    q, _ = cam.ultimo()
                    if q is not None:
                        h, w = q.shape[:2]
                        if w > 480:
                            q = cv2.resize(q, (480, int(h * 480 / w)))
                        ok, jpg = cv2.imencode(".jpg", q, [cv2.IMWRITE_JPEG_QUALITY, 60])
                        if ok:
                            b = jpg.tobytes()
                            self.wfile.write(b"--" + bd.encode() + b"\r\nContent-Type: image/jpeg\r\nContent-Length: "
                                             + str(len(b)).encode() + b"\r\n\r\n" + b + b"\r\n")
                            self.wfile.flush()
                    time.sleep(0.2)
            except (BrokenPipeError, ConnectionResetError, OSError):
                pass
            self.close_connection = True

    srv = ThreadingHTTPServer((host, int(porta)), H)
    srv.daemon_threads = True
    return srv
