import collections
import logging
import threading
import time

log = logging.getLogger("ponte.dedupe")


class Dedupe:
    """Mesmo valor na mesma camera em menos de `segundos` nao gera novo alerta.
    B11 "placa parada": com parada=True, se o valor foi visto sem sair do quadro (intervalo entre
    leituras < `saida_segundos`), so volta a subir depois de `parada_segundos` do ultimo envio."""

    def __init__(self, segundos=120, relogio=time.monotonic, parada_segundos=0, saida_segundos=60):
        self.seg, self.rel, self.ult, self.lock = segundos, relogio, {}, threading.Lock()
        self.parada, self.saida, self.visto = parada_segundos, saida_segundos, {}

    def novo(self, cam, valor, parada=False):
        agora = self.rel()
        with self.lock:
            k = (cam, valor)
            t = self.ult.get(k)
            v = self.visto.get(k)
            self.visto[k] = agora
            if t is not None and agora - t < self.seg:
                return False
            if parada and self.parada and t is not None and v is not None and agora - v < self.saida \
                    and agora - t < self.parada:
                return False
            self.ult[k] = agora
            if len(self.ult) > 5000:
                lim = max(self.seg, self.parada)
                self.ult = {a: b for a, b in self.ult.items() if agora - b < lim}
                self.visto = {a: b for a, b in self.visto.items() if agora - b < max(lim, self.saida)}
            return True


class LimiteTaxa:
    """B10: no maximo `por_minuto` eventos por camera em 60 s (janela deslizante).
    O excesso e descartado com 1 log agregado por minuto e por camera."""

    def __init__(self, por_minuto=20, relogio=time.monotonic):
        self.max, self.rel, self.lock = int(por_minuto), relogio, threading.Lock()
        self.marcas = collections.defaultdict(collections.deque)
        self.descartes = {}  # cam -> [inicio_da_janela_do_log, contagem]

    def permitir(self, cam):
        agora = self.rel()
        with self.lock:
            dq = self.marcas[cam]
            while dq and agora - dq[0] >= 60:
                dq.popleft()
            d = self.descartes.get(cam)
            if d and agora - d[0] >= 60:
                log.warning("Camera %s: %d identificacoes descartadas no ultimo minuto (limite %d/min)", cam, d[1], self.max)
                self.descartes.pop(cam)
                d = None
            if len(dq) < self.max:
                dq.append(agora)
                return True
            if d is None:
                log.warning("Camera %s passou de %d eventos/min; excesso descartado", cam, self.max)
                self.descartes[cam] = [agora, 1]
            else:
                d[1] += 1
            return False
