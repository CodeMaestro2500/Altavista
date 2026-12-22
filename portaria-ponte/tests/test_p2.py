"""Lote P2 da ponte: B39 (fila offline em disco) e origem localhost so no modo --teste."""
import datetime
import json
import logging
import threading

import pytest

from ponte.app import Ponte
from ponte.cliente import ClienteAppsScript
from ponte.config import PADRAO, carregar, validar
from ponte.fila import FilaOffline
from ponte.servidor import criar_servidor, origem_permitida
from tests.test_http import OK_ORIGEM, SEG, Falso, falso, req  # noqa: F401

MORTO = "http://127.0.0.1:9/exec"  # porta sem ninguem: "sem internet"


def iso(horas_atras=0.0):
    return (datetime.datetime.now().astimezone() - datetime.timedelta(hours=horas_atras)).isoformat(timespec="seconds")


def cfg_dados(tmp_path):
    cfg = json.loads(json.dumps(PADRAO))
    cfg["pasta_dados"] = str(tmp_path / "dados")
    return cfg


# ---------- B39 ----------
def test_b39_desliga_sem_internet_religa_e_reenvia_com_hora_original(falso, tmp_path):
    em_placa, em_face = iso(2), iso(1.5)
    p = Ponte(cfg_dados(tmp_path), ClienteAppsScript(MORTO, "CHAVE", timeout=1))
    p.enviar(("cam1", "placa", "ABC1D23", 0.93, em_placa, "QUJD"))
    p.enviar(("cam3", "face", "MR-0012", 0.81, em_face, "FOTO-DE-ROSTO"))
    assert len(p.pendentes_offline) == 2
    arq = tmp_path / "dados" / "fila_offline.json"
    txt = arq.read_text(encoding="utf-8")
    assert "FOTO-DE-ROSTO" not in txt and "QUJD" in txt          # sem foto de rosto no disco
    del p                                                         # "desligou" a ponte

    p2 = Ponte(cfg_dados(tmp_path), ClienteAppsScript(falso, "CHAVE"))   # religou, com internet
    assert len(p2.pendentes_offline) == 2
    assert p2.reenviar_offline() == 2
    ev = [c for _, c in Falso.recebidos if c["acao"] == "portaria_evento"]
    assert [(e["tipo"], e["em"]) for e in ev] == [("placa", em_placa), ("face", em_face)]   # hora original
    assert ev[0]["foto"] == "QUJD" and "foto" not in ev[1]
    assert len(p2.pendentes_offline) == 0 and json.loads(arq.read_text(encoding="utf-8")) == []
    assert p2.saude()["fila_offline"] == 0


def test_b39_limite_500_descarta_o_mais_antigo_com_log(tmp_path, caplog):
    f = FilaOffline(str(tmp_path / "f.json"))
    with caplog.at_level(logging.WARNING, "ponte.fila"):
        for i in range(503):
            f.append(("cam1", "placa", "AAA%04d" % i, 0.9, iso(), None))
    assert len(f) == 500 and next(iter(f))[2] == "AAA0003"
    assert sum("descartado o mais antigo" in r.message for r in caplog.records) == 3
    assert len(json.loads((tmp_path / "f.json").read_text())) == 500


def test_b39_ao_abrir_descarta_mais_de_24h_e_arquivo_corrompido(tmp_path, caplog):
    arq = tmp_path / "f.json"
    arq.write_text(json.dumps([["cam1", "placa", "OLD1A23", 0.9, iso(25), None],
                               ["cam1", "placa", "NEW1A23", 0.9, iso(1), None],
                               ["cam1", "outro", "X", 0.9, iso(1), None],
                               ["cam3", "face", "MR-0012", 0.8, iso(1), "FOTO"]]))
    with caplog.at_level(logging.WARNING, "ponte.fila"):
        f = FilaOffline(str(arq))
    assert [i[2] for i in f] == ["NEW1A23", "MR-0012"] and list(f)[1][5] is None
    assert any("mais de 24 h" in r.message for r in caplog.records)
    arq.write_text("{quebrado")
    with caplog.at_level(logging.ERROR, "ponte.fila"):
        assert len(FilaOffline(str(arq))) == 0
    assert (tmp_path / "f.json.corrompido").exists() and any("ilegivel" in r.message for r in caplog.records)


def test_b39_rede_fora_mantem_recusa_do_servidor_descarta(tmp_path):
    f = FilaOffline(str(tmp_path / "f.json"))
    for v in ("A", "B", "C"):
        f.append(("cam1", "placa", v, 0.9, iso(), None))

    def rede_fora(it):
        raise OSError("sem rede")
    assert f.reenviar(rede_fora) == 0 and len(f) == 3
    assert f.reenviar(lambda it: {"ok": False, "erro": "chave"}) == 0 and len(f) == 3   # chave: espera
    resp = iter([{"ok": False, "erro": "em fora do prazo"}, {"ok": True}, {"ok": True}])
    assert f.reenviar(lambda it: next(resp)) == 2 and len(f) == 0


# ---------- origem localhost so no modo --teste ----------
LOCAIS = ("http://localhost:8000", "http://127.0.0.1:5173", "http://LOCALHOST:8000/")
RUINS = ("http://localhost", "http://localhost.evil.com:80", "http://127.0.0.1.evil.com:80", "https://evil.com",
         "http://127.0.0.1:8000/x", "http://user@localhost:80", "null", "http://[::1]:80")


def test_origem_local_so_em_teste():
    for o in LOCAIS:
        assert origem_permitida(o, [OK_ORIGEM]) is False, o                 # fora do modo teste: recusa
        assert origem_permitida(o, [o], teste=False) is False, o           # nem listada explicitamente
        assert origem_permitida(o, [OK_ORIGEM], teste=True) is True, o
    for o in RUINS:
        assert origem_permitida(o, [OK_ORIGEM], teste=True) is False, o
    assert origem_permitida(OK_ORIGEM, [OK_ORIGEM], teste=True) is True


def test_config_local_so_com_teste(tmp_path):
    cfg = json.loads(json.dumps(PADRAO)); cfg["origens_permitidas"] = ["http://localhost:8000"]
    with pytest.raises(ValueError):
        validar(json.loads(json.dumps(cfg)))
    assert validar(json.loads(json.dumps(cfg)), teste=True)["modo_teste"] is True
    # o config.yaml nao consegue ligar o modo teste sozinho
    (tmp_path / "c.json").write_text(json.dumps({"modo_teste": True, "origens_permitidas": ["http://localhost:8000"]}))
    with pytest.raises(ValueError):
        carregar(str(tmp_path / "c.json"))
    (tmp_path / "c.json").write_text(json.dumps({"modo_teste": True, "origens_permitidas": [OK_ORIGEM]}))
    assert carregar(str(tmp_path / "c.json"))["modo_teste"] is False
    assert carregar(str(tmp_path / "c.json"), teste=True)["modo_teste"] is True


class _P:
    def __init__(self, teste):
        self.cfg = dict(json.loads(json.dumps(PADRAO)), ponte_segredo=SEG, modo_teste=teste)

    def saude(self):
        return {"ok": True, "versao": "x", "cams": []}


@pytest.mark.parametrize("teste", [False, True])
def test_http_origem_local(teste):
    app = _P(teste)
    srv = criar_servidor(app, 0, [OK_ORIGEM])
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    app.porta = srv.server_port
    try:
        for o in ("http://localhost:8000", "http://127.0.0.1:5173"):
            r, _ = req(app, "GET", "/saude", cab={"Origin": o, "X-Ponte": SEG})
            assert r.status == (200 if teste else 403), o
            assert (r.getheader("Access-Control-Allow-Origin") == o) is teste
        r, _ = req(app, "GET", "/saude", cab={"Origin": "http://localhost.evil.com:80", "X-Ponte": SEG})
        assert r.status == 403
        r, _ = req(app, "GET", "/saude", cab={"Origin": OK_ORIGEM, "X-Ponte": SEG})
        assert r.status == 200
    finally:
        srv.shutdown()
