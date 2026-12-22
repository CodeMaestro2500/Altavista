"""Baixa os modelos abertos de rosto (OpenCV Zoo, licenca Apache-2.0/MIT) e confere o sha256.
Uso: python baixar_modelos.py [pasta]   (padrao: ./modelos)"""
import hashlib
import json
import os
import sys
import urllib.request

BASE = "https://github.com/opencv/opencv_zoo/raw/main/models/"
MODELOS = {
    "face_detection_yunet_2023mar.onnx": BASE + "face_detection_yunet/face_detection_yunet_2023mar.onnx",
    "face_recognition_sface_2021dec.onnx": BASE + "face_recognition_sface/face_recognition_sface_2021dec.onnx",
}
AQUI = os.path.dirname(os.path.abspath(__file__))
# sha256 OFICIAIS (B21): tirados dos ponteiros git-lfs do opencv_zoo (campo "oid sha256:" de
# https://raw.githubusercontent.com/opencv/opencv_zoo/main/models/<modelo>.onnx). Arquivo diferente e recusado.
# Se modelos.sha256.json estiver vazio, o primeiro download fixa o valor em modelos/sha256.json (confira uma vez).
ESPERADO = json.load(open(os.path.join(AQUI, "modelos.sha256.json"))) if os.path.exists(os.path.join(AQUI, "modelos.sha256.json")) else {}


def sha256(caminho):
    h = hashlib.sha256()
    with open(caminho, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def main(pasta):
    os.makedirs(pasta, exist_ok=True)
    fixo_arq = os.path.join(pasta, "sha256.json")
    fixo = json.load(open(fixo_arq)) if os.path.exists(fixo_arq) else {}
    erro = False
    for nome, url in MODELOS.items():
        dest = os.path.join(pasta, nome)
        if not os.path.exists(dest):
            print("Baixando", nome, "...")
            urllib.request.urlretrieve(url, dest + ".part")
            os.replace(dest + ".part", dest)
        h = sha256(dest)
        esperado = ESPERADO.get(nome) or fixo.get(nome)
        if esperado and esperado != h:
            print("ERRO: %s e um modelo diferente do oficial (sha256 %s). Arquivo apagado." % (nome, h))
            os.remove(dest)
            erro = True
            continue
        if not esperado:
            fixo[nome] = h
            print("Fixado sha256 de %s = %s (confira com o site do opencv_zoo)" % (nome, h))
        else:
            print("OK", nome, h)
    json.dump(fixo, open(fixo_arq, "w"), indent=1)
    try:
        import cv2
        cv2.FaceDetectorYN.create(os.path.join(pasta, "face_detection_yunet_2023mar.onnx"), "", (320, 320))
        cv2.FaceRecognizerSF.create(os.path.join(pasta, "face_recognition_sface_2021dec.onnx"), "")
        print("Modelos carregam no OpenCV: OK")
    except Exception as e:
        print("ERRO ao carregar modelos no OpenCV:", e)
        erro = True
    return 1 if erro else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(AQUI, "modelos")))
