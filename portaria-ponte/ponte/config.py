import json
import os
import re

PADRAO = {
    "apps_script_url": "",
    "portaria_chave": "",
    "ponte_segredo": "",
    "porta": 8790,
    # B1: origem EXATA da pagina do ALTAVISTA (Configuracao da portaria mostra e copia). Sem curinga.
    "origens_permitidas": [],
    "limiares": {"placa_confianca": 0.55, "placa_confirmacoes": 2, "face_deteccao": 0.85,
                 "face_reconhecimento": 0.40, "face_tamanho_min_px": 60, "dedupe_segundos": 120,
                 "eventos_por_minuto": 20, "placa_parada_minutos": 30, "placa_saida_segundos": 60},
    "tesseract_cmd": "",
    "pasta_modelos": "modelos",
    "pasta_dados": "dados",
    "pasta_logs": "logs",
    "sync_minutos": 5,
    "ping_segundos": 60,
    "cameras": [],
}
TIPOS = ("placa", "face", "livre")
RE_ORIGEM = re.compile(r"^https://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(:\d{1,5})?$")
RE_ORIGEM_TESTE = re.compile(r"^http://(localhost|127\.0\.0\.1):\d{1,5}$")
RE_SEGREDO = re.compile(r"^[A-Za-z0-9_-]{24,128}$")


def carregar(caminho, teste=False):
    """`teste=True` so vem do argumento --teste da linha de comando (nunca do arquivo)."""
    with open(caminho, "r", encoding="utf-8") as f:
        txt = f.read()
    if caminho.lower().endswith((".yaml", ".yml")):
        import yaml
        dados = yaml.safe_load(txt) or {}
    else:
        dados = json.loads(txt)
    dados.pop("modo_teste", None)  # o arquivo nao liga o modo teste
    cfg = json.loads(json.dumps(PADRAO))
    lim = dict(cfg["limiares"], **(dados.get("limiares") or {}))
    cfg.update(dados)
    cfg["limiares"] = lim
    base = os.path.dirname(os.path.abspath(caminho))
    for k in ("pasta_modelos", "pasta_dados", "pasta_logs"):
        if not os.path.isabs(cfg[k]):
            cfg[k] = os.path.join(base, cfg[k])
    return validar(cfg, teste=teste)


def validar(cfg, teste=False):
    erros = []
    if cfg.get("host", "127.0.0.1") != "127.0.0.1":
        erros.append("host: a ponte so escuta em 127.0.0.1")
    cfg["host"] = "127.0.0.1"
    if not (1024 <= int(cfg["porta"]) <= 65535):
        erros.append("porta invalida")
    orig = cfg.get("origens_permitidas") or []
    if not isinstance(orig, list):
        erros.append("origens_permitidas deve ser uma lista")
        orig = []
    orig = [str(o).strip().lower().rstrip("/") for o in orig]
    cfg["origens_permitidas"] = orig
    for o in orig:
        if not RE_ORIGEM.match(str(o)) and not (teste is True and RE_ORIGEM_TESTE.match(str(o))):
            erros.append("origens_permitidas: %r invalida (use a origem exata https://host, sem '*' e sem caminho)" % o)
    seg = str(cfg.get("ponte_segredo") or "")
    if seg.upper().startswith("COLE"):
        erros.append("ponte_segredo: troque o exemplo pelo segredo da Configuracao da portaria")
    elif seg and not RE_SEGREDO.match(seg):
        erros.append("ponte_segredo: 24 a 128 caracteres A-Z a-z 0-9 _ - (copie da Configuracao da portaria)")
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
    cfg["modo_teste"] = teste is True
    if erros:
        raise ValueError("config: " + "; ".join(erros))
    return cfg


def mascarar(fonte):
    """Esconde usuario:senha de uma URL RTSP para log e tela."""
    return re.sub(r"(rtsp://)([^@/]+)@", r"\1***@", str(fonte))


def mascarar_url(texto):
    """Esconde segredo/chave em caminhos e URLs (?k=, chave=, token=)."""
    return re.sub(r"((?:^|[?&])(?:k|chave|token)=)[^&\s]*", r"\1***", str(texto))
