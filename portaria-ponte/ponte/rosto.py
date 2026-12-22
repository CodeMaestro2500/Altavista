"""Rostos: YuNet (detecta) + SFace (reconhece), modelos abertos do OpenCV Zoo, CPU.
Os modelos faciais (vetores) ficam SO neste computador, criptografados (Fernet/AES).
Nenhuma imagem de rosto e gravada em disco nem enviada para a nuvem."""
import json
import os
import re
import threading
import time

import numpy as np
from cryptography.fernet import Fernet, InvalidToken

RE_MORADOR = re.compile(r"^MR-\d{1,8}$")
MODELO_DET, MODELO_REC = "face_detection_yunet_2023mar.onnx", "face_recognition_sface_2021dec.onnx"


def conferir_modelos(pasta, esperado):
    """B21 -> ("ok"|"ausente"|"adulterado"|"sem_hash", detalhe). Compara com os sha256 oficiais."""
    import hashlib
    for nome in (MODELO_DET, MODELO_REC):
        arq = os.path.join(pasta, nome)
        if not os.path.exists(arq):
            return "ausente", nome
        if not esperado.get(nome):
            return "sem_hash", nome
        h = hashlib.sha256()
        with open(arq, "rb") as f:
            for b in iter(lambda: f.read(1 << 20), b""):
                h.update(b)
        if h.hexdigest() != esperado[nome].lower():
            return "adulterado", "%s (sha256 %s)" % (nome, h.hexdigest())
    return "ok", ""


def gerar_chave(caminho):
    if os.path.exists(caminho):
        return False
    os.makedirs(os.path.dirname(os.path.abspath(caminho)), exist_ok=True)
    with open(caminho, "wb") as f:
        f.write(Fernet.generate_key())
    try:
        os.chmod(caminho, 0o600)
    except OSError:
        pass
    return True


class CofreRostos:
    """{morador_id: {"nome":..., "vetores":[[128 floats], ...], "em":...}} criptografado."""

    def __init__(self, arquivo, arquivo_chave=None, chave=None):
        self.arq, self.lock = arquivo, threading.RLock()
        if chave is None:
            with open(arquivo_chave, "rb") as f:
                chave = f.read().strip()
        self.f = Fernet(chave)
        self.dados = self._carregar()
        self._cache = None

    def _carregar(self):
        if not os.path.exists(self.arq):
            return {}
        with open(self.arq, "rb") as f:
            bruto = f.read()
        try:
            return json.loads(self.f.decrypt(bruto))
        except InvalidToken:
            raise RuntimeError("Arquivo de rostos nao abre com esta chave (chave trocada ou arquivo corrompido).")

    def _salvar(self):
        tmp = self.arq + ".tmp"
        with open(tmp, "wb") as f:
            f.write(self.f.encrypt(json.dumps(self.dados).encode()))
        os.replace(tmp, self.arq)
        self._cache = None

    def gravar(self, morador, nome, vetores):
        if not RE_MORADOR.match(morador):
            raise ValueError("id de morador invalido")
        with self.lock:
            self.dados[morador] = {"nome": nome, "vetores": [list(map(float, v)) for v in vetores],
                                   "em": time.strftime("%Y-%m-%d %H:%M:%S")}
            self._salvar()

    def apagar(self, morador):
        with self.lock:
            if morador in self.dados:
                del self.dados[morador]
                self._salvar()
                return True
            return False

    def ids(self):
        with self.lock:
            return list(self.dados)

    def matriz(self):
        """(ids, matriz normalizada) para comparacao rapida."""
        with self.lock:
            if self._cache is None:
                ids, vs = [], []
                for k, d in self.dados.items():
                    for v in d["vetores"]:
                        ids.append(k); vs.append(v)
                m = np.array(vs, dtype=np.float32).reshape(-1, 128) if vs else np.zeros((0, 128), np.float32)
                if len(m):
                    m /= np.linalg.norm(m, axis=1, keepdims=True) + 1e-9
                self._cache = (ids, m)
            return self._cache


class MotorRosto:
    def __init__(self, modelo_det, modelo_rec, limiar_det=0.85, limiar_rec=0.40, rosto_min=60):
        import cv2
        self.cv2 = cv2
        self.det = cv2.FaceDetectorYN.create(modelo_det, "", (320, 320), limiar_det, 0.3, 50)
        self.rec = cv2.FaceRecognizerSF.create(modelo_rec, "")
        self.limiar_rec, self.rosto_min = limiar_rec, rosto_min
        self.lock = threading.Lock()

    def detectar(self, img):
        with self.lock:
            h, w = img.shape[:2]
            self.det.setInputSize((w, h))
            _, faces = self.det.detect(img)
        if faces is None:
            return []
        return [f for f in faces if min(f[2], f[3]) >= self.rosto_min]

    def vetor(self, img, face):
        with self.lock:
            al = self.rec.alignCrop(img, face)
            v = self.rec.feature(al).flatten().astype(np.float32)
        return v / (np.linalg.norm(v) + 1e-9)

    def vetor_maior_rosto(self, img):
        fs = self.detectar(img)
        if not fs:
            return None
        f = max(fs, key=lambda x: x[2] * x[3])
        return self.vetor(img, f)

    def identificar(self, img, cofre):
        """-> lista de (morador, similaridade) acima do limiar."""
        ids, m = cofre.matriz()
        if not len(ids):
            return []
        achados = {}
        for f in self.detectar(img):
            sims = m @ self.vetor(img, f)
            i = int(np.argmax(sims))
            s = float(sims[i])
            if s >= self.limiar_rec and s > achados.get(ids[i], 0):
                achados[ids[i]] = s
        return sorted(achados.items(), key=lambda x: -x[1])
