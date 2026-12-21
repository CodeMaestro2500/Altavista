import json
import os
import re

PADRAO = {
    "apps_script_url": "",
    "portaria_chave": "",
    "porta": 8790,
    "origens_permitidas": ["https://*.googleusercontent.com", "https://script.google.com",
                           "https://codemaestro2500.github.io"],
    "limiares": {"placa_confianca": 0.55, "placa_confirmacoes": 2, "face_deteccao": 0.85,
                 "face_reconhecimento": 0.40, "face_tamanho_min_px": 60, "dedupe_segundos": 120},
    "tesseract_cmd": "",
    "pasta_modelos": "modelos",
    "pasta_dados": "dados",
    "pasta_logs": "logs",
    "sync_minutos": 5,
    "ping_segundos": 60,
    "cameras": [],
}
TIPOS = ("placa", "face", "livre")


def carregar(caminho):
    with open(caminho, "r", encoding="utf-8") as f:
        txt = f.read()
    if caminho.lower().endswith((".yaml", ".yml")):
        import yaml
        dados = yaml.safe_load(txt) or {}
    else:
        dados = json.loads(txt)
    cfg = json.loads(json.dumps(PADRAO))
    lim = dict(cfg["limiares"], **(dados.get("limiares") or {}))
    cfg.update(dados)
    cfg["limiares"] = lim
    base = os.path.dirname(os.path.abspath(caminho))
    for k in ("pasta_modelos", "pasta_dados", "pasta_logs"):
        if not os.path.isabs(cfg[k]):
            cfg[k] = os.path.join(base, cfg[k])
    return validar(cfg)


def validar(cfg):
    erros = []
    if cfg.get("host", "127.0.0.1") != "127.0.0.1":
        erros.append("host: a ponte so escuta em 127.0.0.1")
    cfg["host"] = "127.0.0.1"
    if not (1024 <= int(cfg["porta"]) <= 65535):
        erros.append("porta invalida")
    ids = set()
    for c in cfg["cameras"]:
        if not re.match(r"^[A-Za-z0-9_-]{1,20}$", str(c.get("id", ""))):
            erros.append("camera sem id valido: %r" % c.get("id"))
        if c.get("id") in ids:
            erros.append("camera repetida: %s" % c.get("id"))
        ids.add(c.get("id"))
        c.setdefault("nome", c.get("id"))
        c.setdefault("tipo", "livre")
        c.setdefault("fps_analise", 2 if c["tipo"] == "placa" else 3)
        c.setdefault("roi", None)
        if c["tipo"] not in TIPOS:
            erros.append("camera %s: tipo deve ser placa, face ou livre" % c.get("id"))
        if "fonte" not in c:
            erros.append("camera %s: falta 'fonte' (RTSP ou numero da webcam)" % c.get("id"))
        if c["roi"] is not None and (len(c["roi"]) != 4 or not all(0 <= v <= 1 for v in c["roi"])):
            erros.append("camera %s: roi = [x, y, largura, altura] em fracao 0..1" % c.get("id"))
    if erros:
        raise ValueError("config: " + "; ".join(erros))
    return cfg


def mascarar(fonte):
    """Esconde usuario:senha de uma URL RTSP para log e tela."""
    return re.sub(r"(rtsp://)([^@/]+)@", r"\1***@", str(fonte))
