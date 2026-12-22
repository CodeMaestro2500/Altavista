"""Servidor local: CORS, PNA, SSE, /saude, /rosto, e contrato JSON do doPost com servidor falso."""
import http.client
import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import numpy as np
import pytest

from ponte.app import Ponte
from ponte.cliente import ClienteAppsScript
from ponte.config import PADRAO, mascarar, validar
from ponte.rosto import CofreRostos, gerar_chave
from ponte.servidor import criar_servidor, origem_permitida

OK_ORIGEM = "https://n-abc-0lu-script.googleusercontent.com"
ORIG = [OK_ORIGEM]
SEG = "segredo-local-de-teste-0123456789ab"
TOKEN = "tok_rosto_0123456789AB"


@pytest.mark.parametrize("o,ok", [
    (OK_ORIGEM, True),
    (OK_ORIGEM + "/", True),
    ("https://N-ABC-0lu-script.googleusercontent.com", True),
    ("https://n-OUTRO-0lu-script.googleusercontent.com", False),
    ("https://script.google.com", False),
    ("http://n-abc-0lu-script.googleusercontent.com", False),
    ("https://evil.com", False),
    ("https://n-abc-0lu-script.googleusercontent.com.evil.com", False),
    ("https://n-abc-0lu-script.googleusercontent.com:444", False),
    ("null", False), ("", False),
])
def test_origens(o, ok):
    assert origem_permitida(o, ORIG) is ok


def test_validar_host():
    cfg = json.loads(json.dumps(PADRAO)); cfg["host"] = "0.0.0.0"
    with pytest.raises(ValueError):
        validar(cfg)
    with pytest.raises(ValueError):
        criar_servidor(None, 0, ORIG, host="0.0.0.0")
    for ruim in (["https://*.googleusercontent.com"], ["https://x.com/caminho"], ["http://x.com"], "x"):
        cfg = json.loads(json.dumps(PADRAO)); cfg["origens_permitidas"] = ruim
        with pytest.raises(ValueError):
            validar(cfg)
    cfg = json.loads(json.dumps(PADRAO)); cfg["ponte_segredo"] = "curto"
    with pytest.raises(ValueError):
        validar(cfg)
    with pytest.raises(ValueError):
        criar_servidor(None, 0, ["https://*.googleusercontent.com"], segredo=SEG)


def test_mascara():
    assert mascarar("rtsp://admin:segredo@1.2.3.4:554/cam") == "rtsp://***@1.2.3.4:554/cam"


# ---------- servidor falso do Apps Script ----------
class Falso(BaseHTTPRequestHandler):
    recebidos, gets, usados = [], [], []
    consent, token, syncs = True, None, 0

    def log_message(self, *a):
        pass

    def do_POST(self):
        corpo = self.rfile.read(int(self.headers["Content-Length"]))
        Falso.recebidos.append((self.headers["Content-Type"], json.loads(corpo)))
        self.send_response(302)  # como o /exec real
        self.send_header("Location", "/echo")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        Falso.gets.append(self.path)
        if self.path.startswith("/exec?"):
            r = {"ok": False, "erro": "use POST"}
        else:
            ult = Falso.recebidos[-1][1]
            if ult.get("chave") != "CHAVE":
                r = {"ok": False, "erro": "chave"}
            elif ult["acao"] == "portaria_sync":
                Falso.syncs += 1
                m = {"id": "MR-0012", "nome": "Ana Souza", "unidade": "999", "consentimento_face": Falso.consent}
                if Falso.token:
                    m["token_rosto"] = Falso.token
                r = {"ok": True, "moradores": [m], "placas": []}
            elif ult["acao"] == "portaria_rosto_usado":
                Falso.usados.append((ult["morador"], ult["token"]))
                if Falso.token == ult["token"]:
                    Falso.token = None
                r = {"ok": True}
            elif ult["acao"] == "portaria_evento":
                r = {"ok": True, "evento": "EV-2026-000123", "identificado": True, "unidade": "999",
                     "bloco": "Único", "nome": "Ana Souza", "alerta": True,
                     "pendentes": [{"id": "CR-2026-0042", "tipo": "Pacote", "desde": "21/12 09:10", "ha": "5 h", "prazo": "28/12"}]}
            else:
                r = {"ok": True}
        b = json.dumps(r).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)


@pytest.fixture
def falso():
    Falso.recebidos.clear(); Falso.gets.clear(); Falso.usados.clear()
    Falso.consent, Falso.token, Falso.syncs = True, None, 0
    s = HTTPServer(("127.0.0.1", 0), Falso)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    yield "http://127.0.0.1:%d/exec" % s.server_port
    s.shutdown()


def test_contrato_dopost(falso):
    c = ClienteAppsScript(falso, "CHAVE")
    r = c.evento("cam1", "placa", "ABC1D23", 0.934, "2026-12-21T14:05:00-03:00", foto="QUJD")
    ct, corpo = Falso.recebidos[-1]
    assert ct.startswith("text/plain")
    assert corpo == {"acao": "portaria_evento", "chave": "CHAVE", "cam": "cam1", "tipo": "placa", "valor": "ABC1D23",
                     "confianca": 0.93, "em": "2026-12-21T14:05:00-03:00", "foto": "QUJD"}
    assert r["ok"] and r["evento"].startswith("EV-") and r["pendentes"][0]["id"] == "CR-2026-0042"
    c.evento("cam3", "face", "MR-0012", 0.81, "2026-12-21T14:05:00-03:00", foto="NAO")
    assert "foto" not in Falso.recebidos[-1][1]           # rosto nunca leva foto
    c.ping("1.0.0", [{"id": "cam1", "nome": "x", "tipo": "placa", "ok": True}])
    assert Falso.recebidos[-1][1]["acao"] == "portaria_ping" and Falso.recebidos[-1][1]["versao"] == "1.0.0"
    assert c.sync()["moradores"][0]["id"] == "MR-0012"
    assert Falso.recebidos[-1][1] == {"acao": "portaria_sync", "chave": "CHAVE"}     # B9: sync por POST
    assert not [g for g in Falso.gets if "chave=" in g]                              # chave nunca na URL
    assert ClienteAppsScript(falso, "ERRADA").evento("cam1", "placa", "ABC1234", 1, "x") == {"ok": False, "erro": "chave"}


# ---------- ponte local ----------
class CamFalsa:
    def __init__(self):
        self.id, self.nome, self.tipo, self.ok = "cam1", "Garagem", "placa", True
        self.parar = threading.Event()

    def ultimo(self):
        return np.zeros((240, 320, 3), np.uint8), 1


class MotorFalso:
    def vetor_maior_rosto(self, img):
        return np.ones(128, np.float32) / np.sqrt(128)


@pytest.fixture
def ponte(falso, tmp_path):
    cfg = json.loads(json.dumps(PADRAO)); cfg["porta"] = 0; cfg["ponte_segredo"] = SEG
    gerar_chave(str(tmp_path / "k"))
    p = Ponte(cfg, ClienteAppsScript(falso, "CHAVE"), MotorFalso(), CofreRostos(str(tmp_path / "r"), str(tmp_path / "k")),
              {"cam1": CamFalsa()})
    srv = criar_servidor(p, 0, ORIG)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    p.porta = srv.server_port
    yield p
    p.parar(); srv.shutdown()


def req(p, metodo, caminho, corpo=None, cab=None):
    c = http.client.HTTPConnection("127.0.0.1", p.porta, timeout=5)
    c.request(metodo, caminho, body=corpo, headers=cab or {})
    r = c.getresponse()
    return r, r.read()


def test_preflight_pna(ponte):
    r, _ = req(ponte, "OPTIONS", "/rosto", cab={"Origin": OK_ORIGEM, "Access-Control-Request-Method": "POST",
                                               "Access-Control-Request-Private-Network": "true"})
    assert r.status == 204
    assert r.getheader("Access-Control-Allow-Origin") == OK_ORIGEM
    assert r.getheader("Access-Control-Allow-Private-Network") == "true"
    assert "X-Ponte" in r.getheader("Access-Control-Allow-Headers")
    r, _ = req(ponte, "OPTIONS", "/rosto", cab={"Origin": "https://evil.com"})
    assert r.status == 403 and r.getheader("Access-Control-Allow-Origin") is None


def test_saude(ponte):
    r, b = req(ponte, "GET", "/saude", cab={"Origin": OK_ORIGEM})
    assert r.status == 200 and json.loads(b) == {"ok": True, "versao": "1.1.0"}   # sem segredo: so isso
    r, b = req(ponte, "GET", "/saude", cab={"Origin": OK_ORIGEM, "X-Ponte": SEG})
    d = json.loads(b)
    assert r.status == 200 and d["ok"] and d["versao"] == "1.1.0"
    assert d["cams"] == [{"id": "cam1", "nome": "Garagem", "tipo": "placa", "ok": True}]
    assert r.getheader("Access-Control-Allow-Origin") == OK_ORIGEM
    r, _ = req(ponte, "GET", "/saude", cab={"Origin": "https://evil.com"})
    assert r.status == 403


def test_mjpeg(ponte):
    c = http.client.HTTPConnection("127.0.0.1", ponte.porta, timeout=5)
    c.request("GET", "/cam/cam1.mjpg?k=" + SEG)
    r = c.getresponse()
    assert r.status == 200 and r.getheader("Content-Type").startswith("multipart/x-mixed-replace")
    assert r.read(200).startswith(b"--quadro")
    c.close()


def test_sse_recebe_identificacao(ponte):
    c = http.client.HTTPConnection("127.0.0.1", ponte.porta, timeout=5)
    c.request("GET", "/eventos?k=" + SEG, headers={"Origin": OK_ORIGEM})
    r = c.getresponse()
    assert r.getheader("Content-Type").startswith("text/event-stream")
    r.fp.readline(); r.fp.readline(); r.fp.readline()  # retry + comentario + linha vazia
    import time
    for _ in range(50):
        if ponte.difusor.clientes:
            break
        time.sleep(0.02)
    assert ponte.identificar("cam1", "placa", "ABC1D23", 0.9, "Rk9UTw==")
    assert not ponte.identificar("cam1", "placa", "ABC1D23", 0.9)   # dedupe
    ponte.enviar(ponte.fila.get_nowait())
    assert r.fp.readline() == b"event: identificacao\n"
    d = json.loads(r.fp.readline()[6:])
    assert d["evento"] == "EV-2026-000123" and d["cam"] == "cam1" and d["valor"] == "ABC1D23" and d["foto"] == "Rk9UTw=="
    assert d["alerta"] and d["pendentes"][0]["prazo"] == "28/12"
    c.close()


def test_offline_usa_cadastro_local(tmp_path):
    cfg = json.loads(json.dumps(PADRAO))
    p = Ponte(cfg, ClienteAppsScript("http://127.0.0.1:9/exec", "CHAVE", timeout=1))
    p.aplicar_sync({"ok": True, "moradores": [{"id": "MR-0012", "nome": "Ana", "unidade": "999", "consentimento_face": True}]})
    d = p.enviar(("cam3", "face", "MR-0012", 0.8, "x", None))
    assert d["offline"] and d["nome"] == "Ana" and "foto" not in d and len(p.pendentes_offline) == 1


def test_rosto_consentimento_e_revogacao(ponte):
    import base64
    import cv2
    jpg = base64.b64encode(cv2.imencode(".jpg", np.zeros((50, 50, 3), np.uint8))[1].tobytes()).decode()
    corpo = json.dumps({"morador": "MR-0012", "nome": "Ana Souza", "imagens": [jpg], "token": TOKEN})
    cab = {"Origin": OK_ORIGEM, "Content-Type": "application/json", "X-Ponte": SEG}
    Falso.token = TOKEN
    r, _ = req(ponte, "POST", "/rosto", corpo, {"Origin": OK_ORIGEM, "Content-Type": "text/plain", "X-Ponte": SEG})
    assert r.status == 415                     # sem JSON nao aceita (forca preflight)
    r, _ = req(ponte, "POST", "/rosto", corpo, {"Origin": "https://evil.com", "Content-Type": "application/json"})
    assert r.status == 403
    Falso.consent = False
    r, b = req(ponte, "POST", "/rosto", corpo, cab)
    assert r.status == 403 and json.loads(b)["erro"].startswith("sem consentimento")
    Falso.consent = True
    r, b = req(ponte, "POST", "/rosto", corpo, cab)
    assert r.status == 200 and json.loads(b)["imagens_ok"] == 1 and ponte.cofre.ids() == ["MR-0012"]
    Falso.consent = False                      # morador revogou no sistema
    assert ponte.sincronizar() == 1 and ponte.cofre.ids() == []
    Falso.consent = True
    Falso.token = TOKEN2 = "tok_rosto_novo_456789XY"
    r, _ = req(ponte, "POST", "/rosto", corpo.replace(TOKEN, TOKEN2), cab)
    assert r.status == 200
    r, b = req(ponte, "DELETE", "/rosto/MR-0012", cab={"Origin": OK_ORIGEM})
    assert r.status == 401 and ponte.cofre.ids() == ["MR-0012"]                     # sem segredo nao apaga
    r, b = req(ponte, "DELETE", "/rosto/MR-0012", cab={"Origin": OK_ORIGEM, "X-Ponte": SEG})
    assert json.loads(b)["apagado"] and ponte.cofre.ids() == []


def test_sync_invalido_nao_apaga(ponte):
    ponte.cofre.gravar("MR-0012", "Ana", [np.ones(128)])
    assert ponte.aplicar_sync({"ok": False, "erro": "chave"}) == 0
    assert ponte.aplicar_sync(None) == 0
    assert ponte.cofre.ids() == ["MR-0012"]


def test_miniatura_limite():
    from ponte.app import miniatura
    ruido = np.random.randint(0, 255, (1080, 1920, 3), np.uint8)
    b = miniatura(ruido)
    assert b is None or len(b) <= 60 * 1024
    assert len(miniatura(np.zeros((480, 640, 3), np.uint8))) <= 60 * 1024
