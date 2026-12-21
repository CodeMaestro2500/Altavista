"""Leitura das cameras com reconexao automatica. Fonte: URL RTSP, numero de webcam
ou (modo --teste) uma pasta com imagens/videos."""
import glob
import logging
import os
import threading
import time

from .config import mascarar

os.environ.setdefault("OPENCV_FFMPEG_CAPTURE_OPTIONS", "rtsp_transport;tcp|stimeout;5000000")
log = logging.getLogger("ponte.camera")
IMGS = (".jpg", ".jpeg", ".png", ".bmp")
VIDS = (".mp4", ".avi", ".mkv", ".mov")


class Camera(threading.Thread):
    def __init__(self, cfg):
        super().__init__(daemon=True, name="cam-" + cfg["id"])
        self.cfg, self.id, self.nome, self.tipo = cfg, cfg["id"], cfg["nome"], cfg["tipo"]
        self.quadro, self.ok, self.lock, self.parar = None, False, threading.Lock(), threading.Event()
        self.seq = 0

    def ultimo(self):
        with self.lock:
            return self.quadro, self.seq

    def _pub(self, q):
        with self.lock:
            self.quadro = q
            self.seq += 1
        self.ok = True

    def run(self):
        fonte = self.cfg["fonte"]
        if isinstance(fonte, str) and os.path.isdir(fonte):
            return self._pasta(fonte)
        espera = 2
        while not self.parar.is_set():
            import cv2
            src = int(fonte) if str(fonte).isdigit() else fonte
            cap = cv2.VideoCapture(src)
            if not cap.isOpened():
                self.ok = False
                log.warning("Camera %s (%s) nao abriu; nova tentativa em %ss", self.id, mascarar(fonte), espera)
                self.parar.wait(espera); espera = min(30, espera * 2)
                continue
            log.info("Camera %s conectada", self.id)
            espera, falhas = 2, 0
            while not self.parar.is_set():
                ok, q = cap.read()
                if not ok:
                    falhas += 1
                    if falhas > 25:
                        break
                    time.sleep(0.2)
                    continue
                falhas = 0
                self._pub(q)
            cap.release()
            self.ok = False
            log.warning("Camera %s caiu; reconectando", self.id)

    def _pasta(self, pasta):
        import cv2
        sub = os.path.join(pasta, self.id)
        if os.path.isdir(sub):
            pasta = sub
        arqs = sorted(glob.glob(os.path.join(pasta, "*")))
        arqs = [a for a in arqs if a.lower().endswith(IMGS + VIDS)]
        if not arqs:
            log.error("Modo teste: pasta %s sem imagens/videos", pasta)
            return
        while not self.parar.is_set():
            for a in arqs:
                if a.lower().endswith(IMGS):
                    q = cv2.imread(a)
                    for _ in range(6):  # ~2 s por imagem
                        if q is not None:
                            self._pub(q)
                        if self.parar.wait(0.33):
                            return
                else:
                    cap = cv2.VideoCapture(a)
                    while not self.parar.is_set():
                        ok, q = cap.read()
                        if not ok:
                            break
                        self._pub(q)
                        time.sleep(1 / 15)
                    cap.release()
