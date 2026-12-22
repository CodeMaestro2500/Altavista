"""Conversa com o Apps Script (doPost /exec). Corpo JSON como text/plain (sem preflight).
Tudo por POST, inclusive o sync (B9): a chave nunca vai na URL."""
import json
import logging
import urllib.request

log = logging.getLogger("ponte.cliente")


class ClienteAppsScript:
    def __init__(self, url, chave, timeout=15):
        self.url, self.chave, self.timeout = url, chave, timeout

    def _post(self, corpo):
        corpo = dict(corpo, chave=self.chave)
        req = urllib.request.Request(self.url, data=json.dumps(corpo).encode("utf-8"), method="POST",
                                     headers={"Content-Type": "text/plain;charset=utf-8"})
        # o /exec responde 302 para script.googleusercontent.com; o urllib segue como GET (correto)
        with urllib.request.urlopen(req, timeout=self.timeout) as r:
            return json.loads(r.read().decode("utf-8"))

    def evento(self, cam, tipo, valor, confianca, em, foto=None):
        corpo = {"acao": "portaria_evento", "cam": cam, "tipo": tipo, "valor": valor,
                 "confianca": round(float(confianca), 2), "em": em}
        if foto and tipo == "placa":  # rosto NUNCA vai foto
            corpo["foto"] = foto
        r = self._post(corpo)
        if not r.get("ok"):
            log.warning("Servidor recusou evento: %s", r.get("erro"))
        return r

    def ping(self, versao, cams):
        return self._post({"acao": "portaria_ping", "versao": versao, "cams": cams})

    def sync(self):
        # B9: por POST (a chave nunca vai na URL)
        return self._post({"acao": "portaria_sync"})

    def rosto_usado(self, morador, token):
        """B3: avisa o servidor para apagar o token_rosto ja usado (resposta ignorada)."""
        return self._post({"acao": "portaria_rosto_usado", "morador": morador, "token": token})
