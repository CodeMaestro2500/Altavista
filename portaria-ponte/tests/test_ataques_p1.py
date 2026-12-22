"""Lote P1 (aprovacao.md): as provas de conceito do relatorio de qualidade agora precisam FALHAR o ataque."""
import base64
import json
import logging
import os
import shutil
import socket
import time

import cv2
import numpy as np
import pytest
from cryptography.fernet import Fernet

from ponte.app import Ponte, main
from ponte.chave import ARQ_ANTIGO, ARQ_DPAPI, ErroCofre, obter_chave
from ponte.config import PADRAO
from ponte.dedupe import Dedupe, LimiteTaxa
from ponte.rosto import MODELO_DET, MODELO_REC, CofreRostos, conferir_modelos
from tests.test_http import OK_ORIGEM, SEG, TOKEN, Falso, falso, ponte, req  # noqa: F401

OUTRO = "https://n-OUTRO-PROJETO-DE-QUALQUER-UM-0lu-script.googleusercontent.com"
JPG = base64.b64encode(cv2.imencode(".jpg", np.zeros((50, 50, 3), np.uint8))[1].tobytes()).decode()


def corpo_rosto(token=TOKEN, nome="Intruso"):
    d = {"morador": "MR-0012", "nome": nome, "imagens": [JPG]}
    if token is not None:
        d["token"] = token
    return json.dumps(d)


def cab(origem=OK_ORIGEM, seg=SEG, **extra):
    c = {"Content-Type": "application/json"}
    if origem:
        c["Origin"] = origem
    if seg:
        c["X-Ponte"] = seg
    c.update(extra)
    return c


def status(p, metodo, caminho, corpo=None, cabs=None):
    r, _ = req(p, metodo, caminho, corpo, cabs)
    return r.status


# ---------- B1: origem exata ----------
def test_b1_outro_apps_script_recusado(ponte):
    for m, c, b in (("GET", "/saude", None), ("GET", "/eventos?k=" + SEG, None), ("GET", "/cam/cam1.mjpg?k=" + SEG, None),
                    ("POST", "/rosto", corpo_rosto()), ("DELETE", "/rosto/MR-0012", None)):
        assert status(ponte, m, c, b, cab(OUTRO)) == 403, c
    assert status(ponte, "OPTIONS", "/rosto", None, {"Origin": OUTRO}) == 403
    assert status(ponte, "GET", "/saude", None, cab()) == 200
    assert status(ponte, "DELETE", "/rosto/MR-0012", None, cab()) == 200


# ---------- B2: segredo local ----------
def test_b2_sem_segredo_401(ponte):
    for seg in (None, "errado-errado-errado-errado-000"):
        assert status(ponte, "GET", "/eventos" + ("?k=" + seg if seg else ""), None, cab(seg=None)) == 401
        assert status(ponte, "GET", "/cam/cam1.mjpg" + ("?k=" + seg if seg else ""), None, cab(seg=None)) == 401
        assert status(ponte, "POST", "/rosto", corpo_rosto(), cab(seg=seg)) == 401
        assert status(ponte, "DELETE", "/rosto/MR-0012", None, cab(seg=seg)) == 401
    r, b = req(ponte, "GET", "/saude", cab=cab(seg="errado-errado-errado-errado-000"))
    assert json.loads(b) == {"ok": True, "versao": "1.1.0"}               # sem lista de cameras
    # <img> sem Origin e sem segredo (o furo do MJPEG) -> 401
    assert status(ponte, "GET", "/cam/cam1.mjpg", None, {}) == 401
    # ?k= nao vale para POST/DELETE (so cabecalho)
    assert status(ponte, "DELETE", "/rosto/MR-0012?k=" + SEG, None, cab(seg=None)) == 401


def test_b2_segredo_nao_vai_ao_log(ponte, caplog):
    caplog.set_level(logging.DEBUG)
    c = __import__("http.client").client.HTTPConnection("127.0.0.1", ponte.porta, timeout=5)
    c.request("GET", "/cam/cam1.mjpg?k=" + SEG)
    r = c.getresponse(); assert r.status == 200; r.read(50); c.close()
    req(ponte, "GET", "/eventos?k=ERRADO-ERRADO-ERRADO-ERRADO")
    time.sleep(0.2)
    assert caplog.records and SEG not in caplog.text and "ERRADO-ERRADO" not in caplog.text and "k=***" in caplog.text


def test_b2_inundacao_429_mas_segredo_certo_passa(ponte, caplog):
    caplog.set_level(logging.WARNING, "ponte.http")
    cods = [status(ponte, "DELETE", "/rosto/MR-0012", None, cab(seg="x" * 30)) for _ in range(25)]
    assert cods[:20] == [401] * 20 and set(cods[20:]) == {429}
    assert status(ponte, "DELETE", "/rosto/MR-0012", None, cab()) == 200
    assert len([r for r in caplog.records if "Segredo local errado" in r.message]) == 2   # 1o e 20o


# ---------- B3: token de rosto ----------
def test_b3_token_inventado_ausente_e_reuso(ponte):
    Falso.token = TOKEN
    # PoC original: token INVENTADO e sem Origin -> agora 401 (sem segredo)
    assert status(ponte, "POST", "/rosto", corpo_rosto("INVENTADO"), {"Content-Type": "application/json"}) == 401
    assert status(ponte, "POST", "/rosto", corpo_rosto("INVENTADO"), cab()) == 403
    assert status(ponte, "POST", "/rosto", corpo_rosto(None), cab()) == 403
    assert ponte.cofre.ids() == []
    assert status(ponte, "POST", "/rosto", corpo_rosto(), cab()) == 200
    assert ponte.cofre.ids() == ["MR-0012"]
    for _ in range(50):
        if Falso.usados:
            break
        time.sleep(0.02)
    assert Falso.usados == [("MR-0012", TOKEN)]                          # servidor avisado
    Falso.token = TOKEN                                                   # mesmo que o servidor ainda mande
    assert status(ponte, "POST", "/rosto", corpo_rosto(), cab()) == 403  # uso unico


def test_b3_sync_sem_token_recusa_e_forca_sync(ponte):
    Falso.token = None
    n = Falso.syncs
    assert status(ponte, "POST", "/rosto", corpo_rosto("qualquer-coisa-123456"), cab()) == 403
    assert Falso.syncs == n + 1 and ponte.cofre.ids() == []
    Falso.token = TOKEN                    # token gerado depois do ultimo sync: o sync forcado o traz
    assert status(ponte, "POST", "/rosto", corpo_rosto(), cab()) == 200


def test_b3_reuso_apos_reiniciar(ponte, tmp_path):
    Falso.token = TOKEN
    assert status(ponte, "POST", "/rosto", corpo_rosto(), cab()) == 200
    p2 = Ponte(ponte.cfg, ponte.cliente, ponte.motor, CofreRostos(ponte.cofre.arq, str(tmp_path / "k")))
    p2.aplicar_sync({"ok": True, "moradores": [{"id": "MR-0012", "consentimento_face": True, "token_rosto": TOKEN}]})
    Falso.token = TOKEN
    assert p2.cadastrar_rosto(json.loads(corpo_rosto()))[0] == 403


# ---------- B4: Host / DNS rebinding ----------
def test_b4_host_rebinding_421(ponte):
    evil = {"Host": "evil.example:%d" % ponte.porta}
    for m, c, b in (("GET", "/saude", None), ("GET", "/eventos?k=" + SEG, None), ("GET", "/cam/cam1.mjpg?k=" + SEG, None),
                    ("POST", "/rosto", corpo_rosto()), ("DELETE", "/rosto/MR-0012", None), ("OPTIONS", "/rosto", None)):
        h = dict(cab(), **evil) if m != "OPTIONS" else dict(evil, Origin=OK_ORIGEM)
        assert status(ponte, m, c, b, h) == 421, (m, c)
    assert status(ponte, "GET", "/saude", None, {"Host": "127.0.0.1:1"}) == 421     # porta errada
    assert status(ponte, "GET", "/saude", None, {"Host": "localhost:%d" % ponte.porta}) == 200
    s = socket.create_connection(("127.0.0.1", ponte.porta), timeout=5)          # sem Host
    s.sendall(b"GET /saude HTTP/1.1\r\n\r\n")
    assert b" 421 " in s.recv(200)
    s.close()


# ---------- B5: so 127.0.0.1 ----------
def test_b5_so_loopback(ponte):
    import ponte.servidor as sv
    with pytest.raises(ValueError):
        sv.criar_servidor(ponte, 0, [OK_ORIGEM], host="0.0.0.0")
    srv = sv.criar_servidor(ponte, 0, [OK_ORIGEM])
    assert srv.server_address[0] == "127.0.0.1"
    srv.server_close()


# ---------- B6: chave no DPAPI (simulado) ----------
class DPAPIFalso:
    """Simula o DPAPI: o blob so abre na mesma 'maquina+usuario'."""

    def __init__(self, maquina):
        self.f = Fernet(base64.urlsafe_b64encode((maquina * 32)[:32].encode()))

    def proteger(self, d):
        return self.f.encrypt(d)

    def abrir(self, b):
        return self.f.decrypt(b)


def test_b6_migra_e_nao_abre_em_outro_pc(tmp_path, caplog):
    caplog.set_level(logging.INFO, "ponte.chave")
    dados = tmp_path / "dados"; dados.mkdir()
    antiga = Fernet.generate_key()
    (dados / ARQ_ANTIGO).write_bytes(antiga)
    CofreRostos(str(dados / "rostos.dat"), chave=antiga).gravar("MR-0012", "Ana", [np.ones(128)])
    pc1 = DPAPIFalso("PC-PORTARIA\\porteiro")
    k = obter_chave(str(dados), pc1)
    assert k == antiga and not (dados / ARQ_ANTIGO).exists() and (dados / ARQ_DPAPI).exists()
    assert antiga not in (dados / ARQ_DPAPI).read_bytes()
    assert "Chave migrada" in caplog.text
    assert CofreRostos(str(dados / "rostos.dat"), chave=obter_chave(str(dados), pc1)).ids() == ["MR-0012"]
    copia = tmp_path / "pendrive"; shutil.copytree(dados, copia)
    with pytest.raises(ErroCofre):
        obter_chave(str(copia), DPAPIFalso("OUTRO-PC\\fulano"))


def test_b6_sem_dpapi_usa_arquivo_com_aviso(tmp_path, caplog):
    caplog.set_level(logging.WARNING, "ponte.chave")
    k = obter_chave(str(tmp_path), None)
    assert (tmp_path / ARQ_ANTIGO).read_bytes().strip() == k and "Sem DPAPI" in caplog.text
    assert obter_chave(str(tmp_path), None) == k


def test_b6_dpapi_novo(tmp_path):
    k = obter_chave(str(tmp_path), DPAPIFalso("PC"))
    assert not (tmp_path / ARQ_ANTIGO).exists() and obter_chave(str(tmp_path), DPAPIFalso("PC")) == k


# ---------- B7: Content-Length ----------
def test_b7_content_length(ponte):
    for v in ("-1", "abc", "1e3"):
        t0 = time.time()
        assert status(ponte, "POST", "/rosto", "{}", cab(**{"Content-Length": v})) == 400
        assert time.time() - t0 < 1
    s = socket.create_connection(("127.0.0.1", ponte.porta), timeout=5)   # 50 MB anunciados, nada enviado
    s.sendall(("POST /rosto HTTP/1.1\r\nHost: 127.0.0.1:%d\r\nContent-Type: application/json\r\nX-Ponte: %s\r\n"
               "Content-Length: %d\r\n\r\n" % (ponte.porta, SEG, 50 * 1024 * 1024)).encode())
    assert b" 413 " in s.recv(200)
    s.close()
    s = socket.create_connection(("127.0.0.1", ponte.porta), timeout=5)   # sem Content-Length
    s.sendall(("POST /rosto HTTP/1.1\r\nHost: 127.0.0.1:%d\r\nContent-Type: application/json\r\nX-Ponte: %s\r\n\r\n"
               % (ponte.porta, SEG)).encode())
    assert b" 400 " in s.recv(200)
    s.close()


def test_b7_timeout_socket():
    from ponte.servidor import criar_servidor
    srv = criar_servidor(type("A", (), {"cfg": {}})(), 0, [OK_ORIGEM])
    assert srv.RequestHandlerClass.timeout == 15
    srv.server_close()


# ---------- B10: 20 eventos/min por camera ----------
def test_b10_limite_por_camera(caplog):
    caplog.set_level(logging.WARNING, "ponte.dedupe")
    p = Ponte(json.loads(json.dumps(PADRAO)))
    enviados = sum(p.identificar("cam1", "placa", "ABC%04d" % i, 0.9) for i in range(30))
    assert enviados == 20 and p.fila.qsize() == 20
    assert len([r for r in caplog.records if "cam1" in r.message]) == 1
    assert p.identificar("cam2", "placa", "XYZ1A23", 0.9)                   # outra camera nao e afetada
    t = [0.0]
    lim = LimiteTaxa(20, relogio=lambda: t[0])
    assert sum(lim.permitir("c") for _ in range(30)) == 20
    t[0] = 60.0
    assert lim.permitir("c")                                                 # janela andou


# ---------- B11: placa parada ----------
def test_b11_carro_parado_1h_gera_2_eventos():
    t = [0.0]
    d = Dedupe(120, relogio=lambda: t[0], parada_segundos=1800, saida_segundos=60)
    n = 0
    while t[0] < 3600:
        n += d.novo("cam1", "ABC1D23", parada=True)
        t[0] += 10
    assert n == 2
    t[0] += 300                                    # saiu do quadro 5 min e voltou
    assert d.novo("cam1", "ABC1D23", parada=True)
    t2 = [0.0]                                     # rosto: continua o dedupe de 2 min
    f = Dedupe(120, relogio=lambda: t2[0], parada_segundos=1800, saida_segundos=60)
    n = 0
    while t2[0] < 3600:
        n += f.novo("cam3", "MR-0012", parada=False)
        t2[0] += 10
    assert n == 30


def test_b11_na_ponte():
    p = Ponte(json.loads(json.dumps(PADRAO)))
    assert p.dedupe.parada == 1800 and p.dedupe.saida == 60


# ---------- B21: modelos oficiais ----------
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OFICIAL = json.load(open(os.path.join(RAIZ, "modelos.sha256.json")))


def test_b21_hashes_oficiais_preenchidos():
    assert set(OFICIAL) == {MODELO_DET, MODELO_REC}
    assert all(len(v) == 64 for v in OFICIAL.values())


def test_b21_modelo_adulterado(tmp_path):
    (tmp_path / MODELO_DET).write_bytes(b"adulterado")
    (tmp_path / MODELO_REC).write_bytes(b"adulterado")
    est, det = conferir_modelos(str(tmp_path), OFICIAL)
    assert est == "adulterado" and MODELO_DET in det
    assert conferir_modelos(str(tmp_path / "nada"), OFICIAL)[0] == "ausente"


@pytest.mark.skipif(not os.path.exists(os.path.join(RAIZ, "modelos", MODELO_REC)), reason="modelos nao baixados")
def test_b21_modelos_reais_conferem():
    assert conferir_modelos(os.path.join(RAIZ, "modelos"), OFICIAL)[0] == "ok"


def test_b21_ponte_recusa_modelo_adulterado(tmp_path, capsys):
    mod = tmp_path / "modelos"; mod.mkdir()
    (mod / MODELO_DET).write_bytes(b"x"); (mod / MODELO_REC).write_bytes(b"y")
    cfg = {"porta": 8799, "ponte_segredo": SEG, "origens_permitidas": [OK_ORIGEM], "cameras": [],
           "pasta_modelos": str(mod), "pasta_dados": str(tmp_path / "d"), "pasta_logs": str(tmp_path / "l")}
    (tmp_path / "c.json").write_text(json.dumps(cfg))
    try:
        main(["--config", str(tmp_path / "c.json"), "--verificar"])
    finally:
        logging.getLogger().handlers = []
    assert "Modelos: adulterado" in capsys.readouterr().out
    assert "modelo diferente do oficial" in open(tmp_path / "l" / "ponte.log", encoding="utf-8").read()
