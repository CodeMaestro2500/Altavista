"""Servidor local (so 127.0.0.1): /saude, /cam/<id>.mjpg, /eventos (SSE), POST /rosto, DELETE /rosto/<id>.
Checagens em toda rota: Host (421) -> Origin exata (403) -> segredo local X-Ponte / ?k= (401/429).
CORS so para a origem exata do ALTAVISTA + Private Network Access."""
import hmac
import json
import logging
import queue
import re
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from .config import mascarar_url

log = logging.getLogger("ponte.http")


RE_ORIGEM_LOCAL = re.compile(r"^http://(localhost|127\.0\.0\.1):\d{1,5}$")


def origem_permitida(origem, permitidas, teste=False):
    """B1: so a origem EXATA (esquema+host+porta) da lista. Sem curinga.
    So no modo --teste (teste=True): tambem http://localhost:<porta> e http://127.0.0.1:<porta>."""
    if not origem:
        return False
    o = str(origem).strip().lower().rstrip("/")
    if teste is True and RE_ORIGEM_LOCAL.match(o):
        return True
    if not o.startswith("https://"):  # fora do teste, so https (mesmo se alguem listar http:// na mao)
        return False
    return any(o == str(p).strip().lower().rstrip("/") for p in permitidas if "*" not in str(p))


class Guarda:
    """B2: confere o segredo local em tempo constante. Erros: log so do 1o e do N-esimo da janela;
    depois de N erros em 60 s os ERRADOS recebem 429. O segredo certo sempre passa."""

    def __init__(self, segredo, limite=20, janela=60, relogio=time.monotonic):
        self.seg = (segredo or "").encode()
        self.limite, self.janela, self.rel = limite, janela, relogio
        self.lock, self.jan, self.erros = threading.Lock(), None, 0

    def confere(self, dado):
        """-> 200 (ok), 401 (errado) ou 429 (errado, muitas tentativas)."""
        if self.seg and dado and hmac.compare_digest(self.seg, str(dado).encode()):
            return 200
        with self.lock:
            j = int(self.rel() // self.janela)
            if j != self.jan:
                self.jan, self.erros = j, 0
            self.erros += 1
            n = self.erros
        if not self.seg and n == 1:
            log.warning("ponte_segredo vazio no config.yaml: tela e cameras bloqueadas ate preencher")
        elif n == 1 or n == self.limite:
            log.warning("Segredo local errado ou ausente (%d na janela de %d s)", n, self.janela)
        return 429 if n > self.limite else 401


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


LIMITE_CORPO = 8 * 1024 * 1024
ERROS = {401: "segredo", 421: "host", 429: "muitas tentativas"}


def criar_servidor(app, porta, origens, host="127.0.0.1", segredo=None, teste=None):
    if host != "127.0.0.1":
        raise ValueError("a ponte so escuta em 127.0.0.1")
    if any("*" in str(o) for o in origens):
        raise ValueError("origens_permitidas: curinga '*' nao e aceito (use a origem exata)")
    if segredo is None:
        segredo = (getattr(app, "cfg", None) or {}).get("ponte_segredo", "")
    if teste is None:  # so main(--teste) liga; o config.yaml nao consegue (carregar() descarta a chave)
        teste = (getattr(app, "cfg", None) or {}).get("modo_teste") is True
    if teste:
        log.warning("MODO TESTE: aceitando origem http://localhost:<porta> e http://127.0.0.1:<porta>. Nao use na portaria.")
    guarda = Guarda(segredo)

    class H(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"
        server_version = "PontePortaria"
        timeout = 15  # B7: socket nao fica preso esperando corpo

        def log_message(self, fmt, *a):
            log.debug("%s %s", self.address_string(), mascarar_url(fmt % a))

        def _origem(self):
            o = self.headers.get("Origin")
            return o, (o is not None and origem_permitida(o, origens, teste))

        def _cors(self):
            o, ok = self._origem()
            if ok:
                self.send_header("Access-Control-Allow-Origin", o)
                self.send_header("Vary", "Origin")

        def _json(self, cod, obj):
            b = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            if cod >= 400:
                self.close_connection = True  # corpo pode nao ter sido lido
            self.send_response(cod)
            self._cors()
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(b)))
            self.send_header("Cache-Control", "no-store")
            if cod >= 400:
                self.send_header("Connection", "close")
            self.end_headers()
            self.wfile.write(b)

        def _erro(self, cod, erro=None):
            self._json(cod, {"ok": False, "erro": erro or ERROS.get(cod, "erro")})
            return True

        def _host_ok(self):
            """B4 (DNS rebinding): so 127.0.0.1:<porta> ou localhost:<porta>."""
            h = (self.headers.get("Host") or "").strip().lower()
            p = self.server.server_address[1]
            return h in ("127.0.0.1:%d" % p, "localhost:%d" % p)

        def _barrar(self):
            if not self._host_ok():
                log.warning("Host recusado: %r", (self.headers.get("Host") or "")[:80])
                return self._erro(421)
            o, ok = self._origem()
            if o is not None and not ok:
                log.warning("Origem recusada: %s", o[:120])
                return self._erro(403, "origem")
            return False

        def _segredo(self, query=False):
            dado = self.headers.get("X-Ponte")
            if not dado and query:
                dado = (parse_qs(urlparse(self.path).query).get("k") or [""])[0]
            return guarda.confere(dado)

        def _exigir_segredo(self, query=False):
            cod = self._segredo(query)
            if cod != 200:
                return self._erro(cod)
            return False

        def do_OPTIONS(self):
            if not self._host_ok():
                return self._erro(421)
            o, ok = self._origem()
            if not ok:
                self.send_response(403); self.send_header("Content-Length", "0"); self.end_headers()
                return
            self.send_response(204)
            self._cors()
            self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Ponte")
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Access-Control-Max-Age", "600")
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_GET(self):
            if self._barrar():
                return
            p = urlparse(self.path).path
            if p == "/saude":
                if self.headers.get("X-Ponte") and self._segredo() == 200:
                    return self._json(200, app.saude())
                return self._json(200, {"ok": True, "versao": app.saude()["versao"]})
            if p == "/eventos":
                if self._exigir_segredo(query=True):
                    return
                return self._sse()
            m = re.match(r"^/cam/([A-Za-z0-9_-]{1,20})\.mjpg$", p)
            if m:
                if self._exigir_segredo(query=True):
                    return
                return self._mjpeg(m.group(1))
            self._json(404, {"ok": False, "erro": "nao encontrado"})

        def _tamanho(self):
            """B7: -> (n, None) ou (None, codigo)."""
            v = (self.headers.get("Content-Length") or "").strip()
            if not re.match(r"^\d{1,12}$", v):
                return None, 400
            n = int(v)
            if n > LIMITE_CORPO:
                return None, 413
            return n, None

        def do_POST(self):
            if self._barrar():
                return
            if urlparse(self.path).path != "/rosto":
                return self._json(404, {"ok": False, "erro": "nao encontrado"})
            if self._exigir_segredo():
                return
            # exige JSON: um site qualquer nao consegue mandar sem preflight (que barramos)
            if not (self.headers.get("Content-Type") or "").startswith("application/json"):
                return self._erro(415, "use application/json")
            n, cod = self._tamanho()
            if cod:
                return self._erro(cod, "corpo grande demais" if cod == 413 else "Content-Length invalido")
            try:
                corpo = json.loads(self.rfile.read(n) or b"{}")
                if not isinstance(corpo, dict):
                    raise ValueError
            except Exception:
                return self._erro(400, "json invalido")
            cod, r = app.cadastrar_rosto(corpo)
            self._json(cod, r)

        def do_DELETE(self):
            if self._barrar():
                return
            m = re.match(r"^/rosto/(MR-\d{1,8})$", urlparse(self.path).path)
            if not m:
                return self._json(404, {"ok": False, "erro": "nao encontrado"})
            if self._exigir_segredo():
                return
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
