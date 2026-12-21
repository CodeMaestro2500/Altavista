import os

import numpy as np
import pytest

from ponte.dedupe import Dedupe
from ponte.rosto import CofreRostos, gerar_chave


def test_dedupe():
    t = [0.0]
    d = Dedupe(120, relogio=lambda: t[0])
    assert d.novo("cam1", "ABC1234")
    assert not d.novo("cam1", "ABC1234")
    assert d.novo("cam2", "ABC1234")      # outra camera
    assert d.novo("cam1", "XYZ1A23")      # outro valor
    t[0] = 119.9
    assert not d.novo("cam1", "ABC1234")
    t[0] = 120.0
    assert d.novo("cam1", "ABC1234")


def test_cofre_criptografado(tmp_path):
    k, arq = str(tmp_path / "k.key"), str(tmp_path / "rostos.dat")
    assert gerar_chave(k) and not gerar_chave(k)
    c = CofreRostos(arq, k)
    v = np.random.rand(128).astype(np.float32)
    c.gravar("MR-0012", "Ana Souza", [v])
    bruto = open(arq, "rb").read()
    assert b"Ana" not in bruto and b"MR-0012" not in bruto   # nada legivel em disco
    c2 = CofreRostos(arq, k)
    assert c2.ids() == ["MR-0012"]
    ids, m = c2.matriz()
    assert m.shape == (1, 128) and abs(np.linalg.norm(m[0]) - 1) < 1e-5
    assert c2.apagar("MR-0012") and c2.ids() == []
    assert CofreRostos(arq, k).ids() == []
    with pytest.raises(ValueError):
        c2.gravar("../x", "x", [v])


def test_chave_errada(tmp_path):
    k1, k2, arq = str(tmp_path / "a"), str(tmp_path / "b"), str(tmp_path / "r.dat")
    gerar_chave(k1); gerar_chave(k2)
    CofreRostos(arq, k1).gravar("MR-1", "x", [np.ones(128)])
    with pytest.raises(RuntimeError):
        CofreRostos(arq, k2)


MOD = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "modelos")


@pytest.mark.skipif(not os.path.exists(os.path.join(MOD, "face_detection_yunet_2023mar.onnx")),
                    reason="modelos de rosto nao baixados (sem rede aqui)")
def test_motor_rosto_carrega():
    import cv2
    from ponte.rosto import MotorRosto
    m = MotorRosto(os.path.join(MOD, "face_detection_yunet_2023mar.onnx"),
                   os.path.join(MOD, "face_recognition_sface_2021dec.onnx"))
    assert m.detectar(np.zeros((240, 320, 3), np.uint8)) == []
