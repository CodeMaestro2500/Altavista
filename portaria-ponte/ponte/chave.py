"""B6: chave do cofre de rostos protegida pelo DPAPI do Windows (presa a este usuario + este PC).
Copiar a pasta dados/ para outro computador ou usuario nao abre o cofre.
Fora do Windows (testes/Linux) a chave fica em arquivo, com AVISO no log."""
import logging
import os

from cryptography.fernet import Fernet

log = logging.getLogger("ponte.chave")
ARQ_DPAPI, ARQ_ANTIGO = "chave_rostos.dpapi", "chave_rostos.key"
ENTROPIA = b"ALTAVISTA-ponte-rostos-v1"


class ErroCofre(RuntimeError):
    pass


class ProtetorDPAPI:
    """CryptProtectData/CryptUnprotectData via ctypes (sem dependencia extra). So Windows."""

    def __init__(self):
        import ctypes
        from ctypes import wintypes
        self.ct = ctypes

        class BLOB(ctypes.Structure):
            _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_char))]
        self.BLOB = BLOB
        self.c32 = ctypes.windll.crypt32
        self.k32 = ctypes.windll.kernel32
        self.k32.LocalFree.argtypes = [ctypes.c_void_p]

    def _in(self, b):
        buf = self.ct.create_string_buffer(b, len(b))
        return self.BLOB(len(b), self.ct.cast(buf, self.ct.POINTER(self.ct.c_char))), buf

    def _chamar(self, f, dados, desc):
        ent, b1 = self._in(ENTROPIA)
        inb, b2 = self._in(dados)
        out = self.BLOB()
        args = [self.ct.byref(inb), desc, self.ct.byref(ent), None, None, 0x1, self.ct.byref(out)]  # UI_FORBIDDEN
        if not f(*args):
            raise ErroCofre("DPAPI recusou (erro %d)" % self.ct.GetLastError())
        try:
            return self.ct.string_at(out.pbData, out.cbData)
        finally:
            self.k32.LocalFree(self.ct.cast(out.pbData, self.ct.c_void_p))

    def proteger(self, dados):
        return self._chamar(self.c32.CryptProtectData, dados, self.ct.c_wchar_p("ALTAVISTA ponte"))

    def abrir(self, blob):
        return self._chamar(self.c32.CryptUnprotectData, blob, None)


def protetor_padrao():
    if os.name != "nt":
        return None
    try:
        return ProtetorDPAPI()
    except Exception as e:  # pragma: no cover (so Windows)
        log.error("DPAPI indisponivel (%s): chave ficara em arquivo", e)
        return None


def _gravar(caminho, dados):
    tmp = caminho + ".tmp"
    with open(tmp, "wb") as f:
        f.write(dados)
    try:
        os.chmod(tmp, 0o600)
    except OSError:
        pass
    os.replace(tmp, caminho)


def obter_chave(pasta, protetor="padrao"):
    """-> chave Fernet (bytes). Cria, abre ou migra (arquivo antigo -> DPAPI, apagando o antigo)."""
    if protetor == "padrao":
        protetor = protetor_padrao()
    os.makedirs(pasta, exist_ok=True)
    dp, antigo = os.path.join(pasta, ARQ_DPAPI), os.path.join(pasta, ARQ_ANTIGO)
    if protetor is None:
        log.warning("Sem DPAPI (nao e Windows): chave dos rostos em arquivo %s. Use so para teste.", antigo)
        if not os.path.exists(antigo):
            _gravar(antigo, Fernet.generate_key())
        with open(antigo, "rb") as f:
            return f.read().strip()
    if os.path.exists(dp):
        with open(dp, "rb") as f:
            blob = f.read()
        try:
            chave = protetor.abrir(blob)
        except Exception as e:
            raise ErroCofre("O cofre de rostos nao abre neste computador/usuario do Windows (%s). "
                            "Cadastre os rostos de novo neste PC." % e)
        if os.path.exists(antigo):  # migracao interrompida: termina
            os.remove(antigo)
            log.info("Arquivo antigo da chave apagado (%s)", antigo)
        return chave
    if os.path.exists(antigo):
        with open(antigo, "rb") as f:
            chave = f.read().strip()
        origem = "migrada"
    else:
        chave, origem = Fernet.generate_key(), "criada"
    blob = protetor.proteger(chave)
    if protetor.abrir(blob) != chave:
        raise ErroCofre("DPAPI devolveu chave diferente; nada foi alterado")
    _gravar(dp, blob)
    if os.path.exists(antigo):
        os.remove(antigo)
    if origem == "migrada":
        log.info("Chave migrada para o DPAPI do Windows (%s); arquivo antigo apagado", dp)
    else:
        log.info("Chave dos rostos criada no DPAPI do Windows (%s)", dp)
    return chave
