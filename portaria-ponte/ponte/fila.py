"""B39: fila de reenvio offline gravada em disco (sobrevive a desligar a ponte sem internet).
Limite de 500 eventos (o mais antigo sai, com log). Nunca guarda foto de rosto nem vetor:
de um evento de rosto fica so cam, tipo, id do morador, confianca e hora. Eventos com mais de
24 h saem (o servidor so aceita `em` ate 24 h atras), com log."""
import collections
import datetime
import json
import logging
import os
import threading

log = logging.getLogger("ponte.fila")
LIMITE = 500
VALIDADE_S = 24 * 3600
TIPOS = ("placa", "face")


def _idade_s(em, agora=None):
    """Segundos desde `em` (ISO com fuso). None se nao der para ler."""
    try:
        t = datetime.datetime.fromisoformat(str(em))
        if t.tzinfo is None:
            return None
        agora = agora or datetime.datetime.now(datetime.timezone.utc)
        return (agora - t).total_seconds()
    except (TypeError, ValueError):
        return None


def _limpo(item):
    """Normaliza (cam, tipo, valor, conf, em, foto); foto so de placa. None se invalido."""
    try:
        cam, tipo, valor, conf, em, foto = item
    except (TypeError, ValueError):
        return None
    if tipo not in TIPOS:
        return None
    return (str(cam), tipo, str(valor), float(conf), str(em), foto if tipo == "placa" and isinstance(foto, str) else None)


class FilaOffline:
    def __init__(self, arquivo=None, limite=LIMITE):
        self.arq, self.limite = arquivo, limite
        self.itens, self.lock = collections.deque(), threading.Lock()
        self.descartados = 0
        if arquivo:
            self._ler()

    def __len__(self):
        return len(self.itens)

    def __iter__(self):
        return iter(list(self.itens))

    # ---------- disco ----------
    def _ler(self):
        try:
            with open(self.arq, "r", encoding="utf-8") as f:
                dados = json.load(f)
        except FileNotFoundError:
            return
        except (OSError, ValueError) as e:
            ruim = self.arq + ".corrompido"
            try:
                os.replace(self.arq, ruim)
            except OSError:
                pass
            log.error("Fila offline ilegivel (%s); arquivo movido para %s", e, os.path.basename(ruim))
            return
        velhos = invalidos = 0
        for bruto in dados if isinstance(dados, list) else []:
            it = _limpo(bruto)
            if it is None:
                invalidos += 1
                continue
            idade = _idade_s(it[4])
            if idade is None or idade > VALIDADE_S:
                velhos += 1
                continue
            self.itens.append(it)
        while len(self.itens) > self.limite:
            self.itens.popleft()
            invalidos += 1
        if velhos or invalidos:
            log.warning("Fila offline: %d evento(s) com mais de 24 h e %d invalido(s) descartados ao abrir", velhos, invalidos)
        if self.itens:
            log.info("Fila offline: %d evento(s) pendentes recuperados do disco", len(self.itens))
            self._gravar()

    def _gravar(self):
        if not self.arq:
            return
        try:
            os.makedirs(os.path.dirname(self.arq) or ".", exist_ok=True)
            tmp = self.arq + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump([list(i) for i in self.itens], f, ensure_ascii=False)
            os.replace(tmp, self.arq)
        except OSError as e:
            log.error("Nao consegui gravar a fila offline em disco: %s", e)

    # ---------- uso ----------
    def append(self, item):
        it = _limpo(item)
        if it is None:
            log.warning("Fila offline: evento invalido ignorado")
            return False
        with self.lock:
            if len(self.itens) >= self.limite:
                v = self.itens.popleft()
                self.descartados += 1
                log.warning("Fila offline cheia (%d): descartado o mais antigo %s %s %s (total descartado: %d)",
                            self.limite, v[0], v[1], v[4], self.descartados)
            self.itens.append(it)
            self._gravar()
        return True

    def reenviar(self, enviar):
        """`enviar(item)` -> dict de resposta ou exceção. Para no primeiro erro de rede ou de chave
        (o item fica). Recusa do servidor (ex.: `em` antigo) ou evento vencido -> sai com log."""
        enviados = 0
        with self.lock:
            while self.itens:
                it = self.itens[0]
                idade = _idade_s(it[4])
                if idade is None or idade > VALIDADE_S:
                    self.itens.popleft()
                    log.warning("Fila offline: evento %s %s %s com mais de 24 h descartado", it[0], it[1], it[4])
                    continue
                try:
                    r = enviar(it) or {}
                except Exception as e:
                    log.warning("Reenvio offline parou (%s); %d evento(s) aguardando", e, len(self.itens))
                    break
                if not r.get("ok") and r.get("erro") == "chave":
                    log.error("Reenvio offline parou: servidor recusou a chave da portaria")
                    break
                self.itens.popleft()
                if r.get("ok"):
                    enviados += 1
                else:
                    log.warning("Fila offline: servidor recusou %s %s %s (%s); descartado", it[0], it[1], it[4], r.get("erro"))
            self._gravar()
        if enviados:
            log.info("Fila offline: %d evento(s) reenviados", enviados)
        return enviados
