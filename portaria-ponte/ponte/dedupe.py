import threading
import time


class Dedupe:
    """Mesmo valor na mesma camera em menos de `segundos` nao gera novo alerta."""

    def __init__(self, segundos=120, relogio=time.monotonic):
        self.seg, self.rel, self.ult, self.lock = segundos, relogio, {}, threading.Lock()

    def novo(self, cam, valor):
        agora = self.rel()
        with self.lock:
            k = (cam, valor)
            t = self.ult.get(k)
            if t is not None and agora - t < self.seg:
                return False
            self.ult[k] = agora
            if len(self.ult) > 5000:
                self.ult = {a: b for a, b in self.ult.items() if agora - b < self.seg}
            return True
