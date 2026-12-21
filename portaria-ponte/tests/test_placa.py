import shutil

import pytest

from ponte.placa import Votacao, normalizar, placa_valida


@pytest.mark.parametrize("bruto,esperado", [
    ("ABC1234", "ABC1234"), ("abc-1234", "ABC1234"), ("ABC1D23", "ABC1D23"),
    ("A8C1234", "ABC1234"),      # 8 na posicao de letra -> B
    ("ABCI234", "ABC1234"),      # I na posicao de numero -> 1
    ("0BC1234", "OBC1234"),      # 0 na letra -> O
    ("ABC1DZ3", "ABC1D23"),      # Z no numero -> 2
    ("ABC1D2B", "ABC1D28"),      # B no numero -> 8
    ("BR ABC1D23", "ABC1D23"),   # lixo antes (faixa BRASIL)
    ("ABC 1234.", "ABC1234"),
])
def test_normaliza(bruto, esperado):
    assert normalizar(bruto)[0] == esperado


@pytest.mark.parametrize("bruto", ["", "AB12", "ABCDEFG", "1234567", "A?C1234"])
def test_rejeita(bruto):
    assert normalizar(bruto) is None


def test_prefere_menos_correcoes():
    assert normalizar("ABC1234")[1] == 0
    assert normalizar("A8C1234")[1] == 1


def test_validade():
    assert placa_valida("ABC1234") and placa_valida("ABC1D23")
    assert not placa_valida("ABC12D3")


def test_votacao():
    v = Votacao(2, 4)
    assert not v.add("ABC1234", 0)
    assert v.add("ABC1234", 1)
    assert not v.add("XYZ9999", 1)
    assert not v.add("XYZ9999", 9)  # fora da janela


@pytest.mark.skipif(not shutil.which("tesseract"), reason="tesseract nao instalado")
@pytest.mark.parametrize("texto", ["ABC1D23", "BRA2E19", "KLM4321"])
def test_ocr_sintetico(texto):
    import cv2
    import numpy as np
    from ponte.placa import ler_placa
    img = np.full((360, 640, 3), 90, np.uint8)
    cv2.rectangle(img, (180, 150), (460, 230), (255, 255, 255), -1)
    cv2.rectangle(img, (180, 150), (460, 230), (0, 0, 0), 2)
    cv2.putText(img, texto, (195, 212), cv2.FONT_HERSHEY_DUPLEX, 1.6, (0, 0, 0), 3, cv2.LINE_AA)
    r = ler_placa(img)
    assert r and r["valor"] == texto, r


@pytest.mark.skipif(not shutil.which("tesseract"), reason="tesseract nao instalado")
def test_ocr_mercosul_com_ruido():
    """Placa Mercosul (faixa azul) com ruido, desfoque e leve inclinacao numa cena 1280x720."""
    import cv2
    import numpy as np
    from ponte.placa import ler_placa
    rng = np.random.default_rng(1)
    img = rng.integers(40, 120, (720, 1280, 3), dtype=np.uint8)
    pl = np.full((110, 340, 3), 245, np.uint8)
    pl[:24] = (160, 60, 20)
    cv2.putText(pl, "BRASIL", (130, 19), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 1)
    cv2.putText(pl, "RIO2A18", (18, 95), cv2.FONT_HERSHEY_DUPLEX, 2.0, (0, 0, 0), 4, cv2.LINE_AA)
    cv2.rectangle(pl, (0, 0), (339, 109), (0, 0, 0), 3)
    M = cv2.getRotationMatrix2D((170, 55), 4, 1.0)
    pl = cv2.warpAffine(pl, M, (340, 110), borderValue=(80, 80, 80))
    img[400:510, 470:810] = pl
    img = cv2.GaussianBlur(img, (3, 3), 0)
    r = ler_placa(img)
    assert r and r["valor"] == "RIO2A18", r


@pytest.mark.skipif(not shutil.which("tesseract"), reason="tesseract nao instalado")
def test_ocr_sem_placa():
    import numpy as np
    from ponte.placa import ler_placa
    img = np.random.default_rng(2).integers(0, 255, (480, 640, 3), dtype=np.uint8)
    assert ler_placa(img) is None
