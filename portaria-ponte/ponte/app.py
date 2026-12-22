"""Ponte da portaria ALTAVISTA: cameras -> OCR placa / rosto -> Apps Script -> tela (SSE)."""
import argparse
import base64
import datetime
import hashlib
import hmac
import json
import logging
import logging.handlers
import os
import queue
import sys
import threading
import time

from . import VERSAO
from .chave import ErroCofre, obter_chave
from .config import carregar, mascarar
from .dedupe import Dedupe, LimiteTaxa
from .fila import FilaOffline
from .rosto import MODELO_DET, MODELO_REC, RE_MORADOR, CofreRostos, conferir_modelos
from .servidor import Difusor, criar_servidor

log = logging.getLogger("ponte")
LIMITE_FOTO = 60 * 1024


def agora_iso():
    return datetime.datetime.now().astimezone().isoformat(timespec="seconds")


def miniatura(frame, limite=LIMITE_FOTO):
    """JPEG base64 com no maximo `limite` bytes (base64)."""
    import cv2
    h, w = frame.shape[:2]
    larg = min(480, w)
    for qual in (70, 55, 40, 30):
        while True:
            img = cv2.resize(frame, (larg, max(1, int(h * larg / w)))) if larg != w else frame
            ok, jpg = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, qual])
            b = base64.b64encode(jpg.tobytes()).decode()
            if len(b) <= limite:
                return b
            if larg <= 160:
                break
            larg = int(larg * 0.75)
    return None


class Ponte:
    def __init__(self, cfg, cliente=None, motor_rosto=None, cofre=None, cameras=None):
        self.cfg, self.cliente, self.motor, self.cofre = cfg, cliente, motor_rosto, cofre
        self.cameras = cameras or {}
        self.difusor, self.parando = Difusor(), threading.Event()
        lim = cfg["limiares"]
        self.dedupe = Dedupe(lim["dedupe_segundos"], parada_segundos=60 * lim.get("placa_parada_minutos", 30),
                             saida_segundos=lim.get("placa_saida_segundos", 60))
        self.taxa = LimiteTaxa(lim.get("eventos_por_minuto", 20))
        self.modelos = "ok" if motor_rosto else "ausente"
        self.arq_tokens = os.path.join(os.path.dirname(os.path.abspath(cofre.arq)), "tokens_usados.json") if cofre else None
        self.tokens_usados = self._ler_tokens()
        self.lock_rosto = threading.Lock()
        self.fila = queue.Queue(maxsize=500)
        # B39: em disco so quando a pasta de dados e absoluta (carregar() garante); nos testes, memoria
        pd = cfg.get("pasta_dados") or ""
        self.pendentes_offline = FilaOffline(os.path.join(pd, "fila_offline.json") if os.path.isabs(pd) else None)
        self.sync_dados, self.sync_em, self.servidor_ok = None, None, None

    # ---------- estado ----------
    def saude(self):
        return {"ok": True, "versao": VERSAO,
                "cams": [{"id": c.id, "nome": c.nome, "tipo": c.tipo, "ok": bool(c.ok)} for c in self.cameras.values()],
                "servidor": self.servidor_ok, "sync": self.sync_em,
                "rostos": len(self.cofre.ids()) if self.cofre else 0,
                "reconhecimento_facial": self.motor is not None, "modelos": self.modelos,
                "fila_offline": len(self.pendentes_offline)}

    # ---------- token de rosto de uso unico (B3) ----------
    @staticmethod
    def _h(token):
        return hashlib.sha256(token.encode("utf-8")).hexdigest()

    def _ler_tokens(self):
        try:
            with open(self.arq_tokens, "r", encoding="utf-8") as f:
                d = json.load(f)
            lim = time.time() - 86400
            return {k: v for k, v in d.items() if isinstance(v, (int, float)) and v > lim}
        except Exception:
            return {}

    def _marcar_token(self, token):
        self.tokens_usados[self._h(token)] = time.time()
        if self.arq_tokens:
            lim = time.time() - 86400
            self.tokens_usados = {k: v for k, v in self.tokens_usados.items() if v > lim}
            tmp = self.arq_tokens + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(self.tokens_usados, f)
            os.replace(tmp, self.arq_tokens)

    def _token_confere(self, m, token):
        esperado = str((m or {}).get("token_rosto") or "")
        return bool(esperado) and len(esperado) >= 16 and hmac.compare_digest(esperado.encode(), token.encode()) \
            and self._h(token) not in self.tokens_usados

    def _avisar_token_usado(self, mid, token):
        def f():
            try:
                self.cliente.rosto_usado(mid, token)
            except Exception as e:
                log.warning("Aviso de token usado nao chegou ao servidor (%s); o proximo sync resolve", e)
        if self.cliente:
            threading.Thread(target=f, daemon=True, name="token-usado").start()

    # ---------- sync / LGPD ----------
    def _moradores(self):
        return {m.get("id"): m for m in (self.sync_dados or {}).get("moradores", []) if isinstance(m, dict)}

    def aplicar_sync(self, dados):
        if not isinstance(dados, dict) or dados.get("ok") is False or not isinstance(dados.get("moradores"), list):
            log.warning("Sync ignorado (resposta invalida): %s", (dados or {}).get("erro") if isinstance(dados, dict) else "?")
            return 0
        self.sync_dados, self.sync_em = dados, agora_iso()
        apagados = 0
        if self.cofre:
            consentem = {m.get("id") for m in dados["moradores"] if isinstance(m, dict) and m.get("consentimento_face") is True}
            for mid in self.cofre.ids():
                if mid not in consentem:
                    self.apagar_rosto(mid, "consentimento revogado ou morador removido")
                    apagados += 1
        return apagados

    def sincronizar(self):
        try:
            return self.aplicar_sync(self.cliente.sync())
        except Exception as e:
            log.warning("Sync falhou: %s", e)
            return None

    def apagar_rosto(self, mid, motivo):
        ok = bool(self.cofre and self.cofre.apagar(mid))
        if ok:
            log.info("Rosto de %s apagado (%s)", mid, motivo)
        return ok

    def cadastrar_rosto(self, corpo):
        if not self.cofre or not self.motor:
            return 503, {"ok": False, "erro": "reconhecimento facial desligado (modelos nao instalados)"}
        mid, nome = str(corpo.get("morador", "")), str(corpo.get("nome", ""))[:80]
        imgs, token = corpo.get("imagens") or [], str(corpo.get("token") or "")
        if not RE_MORADOR.match(mid) or not isinstance(imgs, list) or not imgs:
            return 400, {"ok": False, "erro": "informe morador (MR-NNNN), imagens e token"}
        if not token or len(token) > 200:
            log.warning("Cadastro de rosto recusado: %s sem token", mid)
            return 403, {"ok": False, "erro": "token"}
        with self.lock_rosto:  # um cadastro por vez: o token nao pode ser usado 2x em paralelo
            return self._cadastrar(mid, nome, imgs, token)

    def _cadastrar(self, mid, nome, imgs, token):
        m = self._moradores().get(mid)
        ok = lambda m: bool(m and m.get("consentimento_face") is True)  # noqa: E731
        if (not ok(m) or not self._token_confere(m, token)) and self.cliente:
            self.sincronizar()  # consentimento/token podem ter acabado de ser gerados
            m = self._moradores().get(mid)
        if not ok(m):
            log.warning("Cadastro de rosto recusado: %s sem consentimento no servidor", mid)
            return 403, {"ok": False, "erro": "sem consentimento registrado no sistema"}
        if not self._token_confere(m, token):
            log.warning("Cadastro de rosto recusado: %s com token ausente, errado ou ja usado", mid)
            return 403, {"ok": False, "erro": "token"}
        import cv2
        import numpy as np
        vetores = []
        for b in imgs[:10]:
            try:
                raw = base64.b64decode(b.split(",", 1)[-1])
                img = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR)
            except Exception:
                img = None
            if img is None:
                continue
            v = self.motor.vetor_maior_rosto(img)  # a imagem nunca vai para o disco
            if v is not None:
                vetores.append(v)
        if not vetores:
            return 422, {"ok": False, "erro": "nenhum rosto encontrado nas fotos"}
        self.cofre.gravar(mid, nome or m.get("nome", ""), vetores)
        self._marcar_token(token)
        self._avisar_token_usado(mid, token)
        log.info("Rosto cadastrado para %s (%d fotos validas)", mid, len(vetores))
        return 200, {"ok": True, "morador": mid, "imagens_ok": len(vetores), "imagens": len(imgs)}

    # ---------- identificacoes ----------
    def identificar(self, cam, tipo, valor, confianca, foto=None):
        if not self.dedupe.novo(cam, valor, parada=(tipo == "placa")):
            return False
        if not self.taxa.permitir(cam):  # B10: no maximo N por minuto por camera
            return False
        try:
            self.fila.put_nowait((cam, tipo, valor, confianca, agora_iso(), foto if tipo == "placa" else None))
        except queue.Full:
            log.error("Fila cheia; identificacao descartada %s %s", cam, valor)
        return True

    def _local(self, tipo, valor):
        if tipo == "face":
            m = self._moradores().get(valor) or {}
            return {"identificado": bool(m), "nome": m.get("nome"), "unidade": m.get("unidade"), "bloco": m.get("bloco")}
        for p in (self.sync_dados or {}).get("placas", []) or []:
            if isinstance(p, dict) and str(p.get("placa", "")).upper() == valor:
                return {"identificado": True, "nome": p.get("nome"), "unidade": p.get("unidade"), "bloco": p.get("bloco")}
        return {"identificado": False}

    def enviar(self, item):
        cam, tipo, valor, conf, em, foto = item
        try:
            if not self.cliente:
                raise ConnectionError("sem servidor configurado")
            r = self.cliente.evento(cam, tipo, valor, conf, em, foto)
            self.servidor_ok = bool(r.get("ok"))
        except Exception as e:
            log.warning("Servidor fora do ar (%s); evento guardado para reenviar", e)
            self.servidor_ok = False
            if self.cliente:
                self.pendentes_offline.append(item)
            r = dict(self._local(tipo, valor), ok=False, offline=True, erro="servidor fora do ar")
        dados = dict(r, cam=cam, tipo=tipo, valor=valor, confianca=conf, em=em)
        if foto:
            dados["foto"] = foto
        self.difusor.publicar("identificacao", dados)
        return dados

    def reenviar_offline(self):
        """B39: reenvia na ordem, com o `em` ORIGINAL (o servidor grava essa hora)."""
        n = self.pendentes_offline.reenviar(lambda it: self.cliente.evento(*it))
        if n:
            self.servidor_ok = True
        return n

    # ---------- lacos ----------
    def _laco_envio(self):
        while not self.parando.is_set():
            try:
                item = self.fila.get(timeout=1)
            except queue.Empty:
                continue
            self.enviar(item)

    def _laco_servidor(self):
        prox_sync = 0
        while not self.parando.is_set():
            try:
                r = self.cliente.ping(VERSAO, self.saude()["cams"])
                self.servidor_ok = bool(r.get("ok"))
                if not r.get("ok"):
                    log.warning("Ping recusado: %s", r.get("erro"))
                elif self.pendentes_offline:
                    self.reenviar_offline()
            except Exception as e:
                self.servidor_ok = False
                log.warning("Ping falhou: %s", e)
            if time.time() >= prox_sync:
                self.sincronizar()
                prox_sync = time.time() + 60 * self.cfg["sync_minutos"]
            self.parando.wait(self.cfg["ping_segundos"])

    def _laco_camera(self, cam):
        import cv2
        from .placa import Votacao, ler_placa
        lim = self.cfg["limiares"]
        voto = Votacao(lim["placa_confirmacoes"])
        intervalo, ult_seq = 1.0 / max(0.2, float(cam.cfg["fps_analise"])), -1
        while not self.parando.is_set():
            t0 = time.time()
            q, seq = cam.ultimo()
            if q is not None and seq != ult_seq:
                ult_seq = seq
                roi = cam.cfg.get("roi")
                if roi:
                    h, w = q.shape[:2]
                    x, y, rw, rh = roi
                    q = q[int(y * h):int((y + rh) * h), int(x * w):int((x + rw) * w)]
                try:
                    if cam.tipo == "placa":
                        r = ler_placa(q, self.cfg.get("tesseract_cmd") or None)
                        if r and r["confianca"] >= lim["placa_confianca"] and voto.add(r["valor"], time.time()):
                            self.identificar(cam.id, "placa", r["valor"], r["confianca"], miniatura(q))
                    elif cam.tipo == "face" and self.motor and self.cofre:
                        for mid, sim in self.motor.identificar(q, self.cofre):
                            self.identificar(cam.id, "face", mid, sim)
                except Exception:
                    log.exception("Erro analisando camera %s", cam.id)
            self.parando.wait(max(0.01, intervalo - (time.time() - t0)))

    def iniciar(self):
        if not self.cfg.get("ponte_segredo"):
            log.warning("ponte_segredo vazio: a tela nao vai ver cameras nem eventos (copie da Configuracao da portaria)")
        if not self.cfg.get("origens_permitidas"):
            log.warning("origens_permitidas vazia: copie a origem exata da Configuracao da portaria")
        srv = criar_servidor(self, self.cfg["porta"], self.cfg["origens_permitidas"])
        threading.Thread(target=srv.serve_forever, daemon=True, name="http").start()
        threading.Thread(target=self._laco_envio, daemon=True, name="envio").start()
        if self.cliente:
            threading.Thread(target=self._laco_servidor, daemon=True, name="servidor").start()
        for c in self.cameras.values():
            c.start()
            if c.tipo in ("placa", "face"):
                threading.Thread(target=self._laco_camera, args=(c,), daemon=True, name="an-" + c.id).start()
        log.info("Ponte %s no ar em http://127.0.0.1:%s", VERSAO, self.cfg["porta"])
        return srv

    def parar(self):
        self.parando.set()
        for c in self.cameras.values():
            c.parar.set()


def hashes_esperados(pasta_modelos):
    """B21: sha256 oficiais (modelos.sha256.json, ao lado da pasta ponte/); se vazio, os fixados no 1o download."""
    d = {}
    for arq in (os.path.join(pasta_modelos, "sha256.json"),
                os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "modelos.sha256.json")):
        try:
            with open(arq, "r", encoding="utf-8") as f:
                d.update({k: v for k, v in json.load(f).items() if v})
        except (OSError, ValueError):
            pass
    return d


def configurar_log(pasta):
    os.makedirs(pasta, exist_ok=True)
    fmt = logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s")
    h = logging.handlers.RotatingFileHandler(os.path.join(pasta, "ponte.log"), maxBytes=1_000_000,
                                             backupCount=5, encoding="utf-8")
    h.setFormatter(fmt)
    s = logging.StreamHandler(sys.stdout)
    s.setFormatter(fmt)
    raiz = logging.getLogger()
    raiz.setLevel(logging.INFO)
    raiz.handlers = [h, s]


def main(argv=None):
    ap = argparse.ArgumentParser(prog="ponte", description="Ponte da portaria ALTAVISTA")
    ap.add_argument("--config", default="config.yaml")
    ap.add_argument("--teste", metavar="PASTA", help="usa imagens/videos da pasta no lugar das cameras")
    ap.add_argument("--gerar-chave", action="store_true", help="cria a chave dos rostos (instalacao)")
    ap.add_argument("--verificar", action="store_true", help="confere config, modelos e servidor e sai")
    a = ap.parse_args(argv)
    if a.gerar_chave:  # na instalacao o config.yaml ainda nao foi preenchido
        try:
            pasta = carregar(a.config, teste=bool(a.teste))["pasta_dados"]
        except (OSError, ValueError):
            pasta = os.path.join(os.path.dirname(os.path.abspath(a.config)), "dados")
        logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
        obter_chave(pasta)
        print("Chave dos rostos pronta.")
        return
    cfg = carregar(a.config, teste=bool(a.teste))
    configurar_log(cfg["pasta_logs"])
    os.makedirs(cfg["pasta_dados"], exist_ok=True)
    from .cameras import Camera
    from .cliente import ClienteAppsScript
    if a.teste:
        for c in cfg["cameras"]:
            c["fonte"] = a.teste
    cliente = ClienteAppsScript(cfg["apps_script_url"], cfg["portaria_chave"]) if cfg["apps_script_url"] else None
    motor = cofre = None
    estado, detalhe = conferir_modelos(cfg["pasta_modelos"], hashes_esperados(cfg["pasta_modelos"]))
    if estado == "adulterado":
        log.error("Reconhecimento facial DESLIGADO: modelo diferente do oficial: %s. Apague e rode baixar_modelos.py", detalhe)
    elif estado == "ausente":
        log.warning("Modelos de rosto ausentes em %s: reconhecimento facial desligado (rode baixar_modelos.py)", cfg["pasta_modelos"])
    else:
        if estado == "sem_hash":
            log.warning("Sem sha256 oficial para %s: confira o modelo com o opencv_zoo", detalhe)
        from .rosto import MotorRosto
        lim = cfg["limiares"]
        try:
            cofre = CofreRostos(os.path.join(cfg["pasta_dados"], "rostos.dat"), chave=obter_chave(cfg["pasta_dados"]))
            motor = MotorRosto(os.path.join(cfg["pasta_modelos"], MODELO_DET), os.path.join(cfg["pasta_modelos"], MODELO_REC),
                               lim["face_deteccao"], lim["face_reconhecimento"], lim["face_tamanho_min_px"])
        except (ErroCofre, RuntimeError) as e:
            log.error("Reconhecimento facial DESLIGADO: %s", e)
            motor = cofre = None
    cams = {c["id"]: Camera(c) for c in cfg["cameras"]}
    for c in cfg["cameras"]:
        log.info("Camera %s '%s' tipo %s fonte %s", c["id"], c["nome"], c["tipo"], mascarar(c["fonte"]))
    p = Ponte(cfg, cliente, motor, cofre, cams)
    p.modelos = estado if estado != "sem_hash" else "ok"
    if a.verificar:
        print("Config OK. Cameras:", len(cams), "| Rosto:", "ligado" if motor else "DESLIGADO", "| Modelos:", p.modelos,
              "| Segredo local:", "ok" if cfg.get("ponte_segredo") else "FALTA", "| Origens:", cfg["origens_permitidas"] or "FALTA")
        if cliente:
            try:
                print("Servidor:", cliente.ping(VERSAO, p.saude()["cams"]))
            except Exception as e:
                print("Servidor FORA:", e)
        return
    p.iniciar()
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        p.parar()
