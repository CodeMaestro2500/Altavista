"""OCR de placa sem camera LPR: OpenCV acha retangulos de placa, Tesseract le,
e a correcao por posicao conserta confusoes O/0, I/1, B/8 (antigo ABC1234 e Mercosul ABC1D23)."""
import re

PARA_LETRA = {"0": "O", "1": "I", "2": "Z", "4": "A", "5": "S", "6": "G", "7": "T", "8": "B"}
PARA_NUM = {"O": "0", "Q": "0", "D": "0", "U": "0", "I": "1", "L": "1", "J": "1", "Z": "2",
            "A": "4", "S": "5", "G": "6", "T": "7", "B": "8"}
RE_ANTIGA = re.compile(r"^[A-Z]{3}[0-9]{4}$")
RE_MERCOSUL = re.compile(r"^[A-Z]{3}[0-9][A-Z][0-9]{2}$")
# posicao: L = letra, N = numero, X = letra (Mercosul) ou numero (antiga)
MOLDE = "LLLNXNN"


def placa_valida(p):
    return bool(RE_ANTIGA.match(p) or RE_MERCOSUL.match(p))


def limpar(texto):
    return re.sub(r"[^A-Z0-9]", "", (texto or "").upper())


def corrigir7(s):
    """Recebe 7 caracteres alfanumericos; devolve (placa, n_correcoes) ou None."""
    if len(s) != 7:
        return None
    out, n = [], 0
    for c, m in zip(s, MOLDE):
        if m == "L" and c.isdigit():
            c2 = PARA_LETRA.get(c)
            if not c2:
                return None
            out.append(c2); n += 1
        elif m == "N" and c.isalpha():
            c2 = PARA_NUM.get(c)
            if not c2:
                return None
            out.append(c2); n += 1
        else:
            out.append(c)
    p = "".join(out)
    return (p, n) if placa_valida(p) else None


def normalizar(texto):
    """Texto bruto do OCR -> (placa, n_correcoes) ou None. Testa todas as janelas de 7."""
    s = limpar(texto)
    melhor = None
    for i in range(0, max(0, len(s) - 6)):
        r = corrigir7(s[i:i + 7])
        if r and (melhor is None or r[1] < melhor[1]):
            melhor = r
    return melhor


def candidatos(gray):
    """Retangulos com cara de placa (proporcao 2..6) a partir de bordas/blackhat."""
    import cv2
    h, w = gray.shape[:2]
    kern = cv2.getStructuringElement(cv2.MORPH_RECT, (13, 5))
    bh = cv2.morphologyEx(gray, cv2.MORPH_BLACKHAT, kern)
    th = cv2.morphologyEx(gray, cv2.MORPH_TOPHAT, kern)
    caixas = []
    for img in (bh, th):
        gx = cv2.Sobel(img, cv2.CV_32F, 1, 0, ksize=3)
        gx = cv2.convertScaleAbs(gx)
        gx = cv2.GaussianBlur(gx, (5, 5), 0)
        gx = cv2.morphologyEx(gx, cv2.MORPH_CLOSE, kern)
        _, b = cv2.threshold(gx, 0, 255, cv2.THRESH_BINARY | cv2.THRESH_OTSU)
        b = cv2.erode(b, None, iterations=1)
        b = cv2.dilate(b, None, iterations=2)
        cs, _ = cv2.findContours(b, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        for c in cs:
            x, y, cw, ch = cv2.boundingRect(c)
            if cw < 50 or ch < 12 or cw > w * 0.95:
                continue
            ar = cw / float(ch)
            if 2.0 <= ar <= 6.5:
                caixas.append((cw * ch, x, y, cw, ch))
    # contorno da propria placa (moldura clara/escura com proporcao de placa)
    ed = cv2.Canny(cv2.bilateralFilter(gray, 9, 50, 50), 40, 160)
    ed = cv2.dilate(ed, None, iterations=1)
    cs, _ = cv2.findContours(ed, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
    for c in cs:
        x, y, cw, ch = cv2.boundingRect(c)
        if cw < 60 or ch < 15 or cw > w * 0.95:
            continue
        ar = cw / float(ch)
        if 2.0 <= ar <= 6.5 and cv2.contourArea(c) > 0.6 * cw * ch:
            caixas.append((cw * ch * 2, x, y, cw, ch))  # prioridade
    caixas.sort(reverse=True)
    unicas = []
    for c in caixas:
        if all(abs(c[1] - u[0]) > 8 or abs(c[2] - u[1]) > 8 or abs(c[3] - u[2]) > 8 for u in unicas):
            unicas.append(c[1:])
    return unicas[:6]


def _ocr(img, tesseract_cmd=None):
    import pytesseract
    if tesseract_cmd:
        pytesseract.pytesseract.tesseract_cmd = tesseract_cmd
    cfg = "--psm 7 --oem 1 -c tessedit_char_whitelist=ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
    d = pytesseract.image_to_data(img, config=cfg, output_type=pytesseract.Output.DICT)
    txt = "".join(t for t in d["text"] if t.strip())
    confs = [float(c) for c, t in zip(d["conf"], d["text"]) if t.strip() and float(c) >= 0]
    return txt, (sum(confs) / len(confs) / 100.0 if confs else 0.0)


def _limpar_borda(bw):
    """Remove moldura/sujeira que encosta na borda (texto preto em fundo branco)."""
    import cv2
    import numpy as np
    inv = 255 - bw
    n, lab, st, _ = cv2.connectedComponentsWithStats(inv, 8)
    h, w = bw.shape
    out = bw.copy()
    for i in range(1, n):
        x, y, cw, ch, area = st[i]
        toca = x == 0 or y == 0 or x + cw >= w or y + ch >= h
        if toca or ch < h * 0.25 or area < 15:
            out[lab == i] = 255
    return out


def ler_placa(frame, tesseract_cmd=None, usar_quadro_inteiro=True):
    """frame BGR -> dict {valor, confianca, caixa} ou None."""
    import cv2
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY) if frame.ndim == 3 else frame
    regioes = candidatos(gray)
    h, w = gray.shape[:2]
    if usar_quadro_inteiro and w <= 900:
        regioes.append((0, 0, w, h))
    melhor = None
    for (x, y, cw, ch) in regioes:
        pad = int(ch * 0.15)
        roi = gray[max(0, y - pad):y + ch + pad, max(0, x - pad):x + cw + pad]
        esc = 80.0 / max(1, roi.shape[0])
        roi = cv2.resize(roi, None, fx=esc, fy=esc, interpolation=cv2.INTER_CUBIC)
        _, bw = cv2.threshold(roi, 0, 255, cv2.THRESH_BINARY | cv2.THRESH_OTSU)
        if bw.mean() < 127:
            bw = 255 - bw
        bw = _limpar_borda(bw)
        bw = cv2.copyMakeBorder(bw, 15, 15, 15, 15, cv2.BORDER_CONSTANT, value=255)
        txt, conf = _ocr(bw, tesseract_cmd)
        r = normalizar(txt)
        if not r:
            continue
        conf = max(0.0, conf - 0.08 * r[1])
        if melhor is None or conf > melhor["confianca"]:
            melhor = {"valor": r[0], "confianca": round(conf, 2), "caixa": (x, y, cw, ch)}
    return melhor


class Votacao:
    """Confirma a placa so quando aparece N vezes em poucos segundos (o OCR erra quadro a quadro)."""

    def __init__(self, confirmacoes=2, janela_s=4.0):
        self.n, self.janela, self.vistos = confirmacoes, janela_s, {}

    def add(self, valor, agora):
        self.vistos = {k: [t for t in v if agora - t <= self.janela] for k, v in self.vistos.items()}
        self.vistos.setdefault(valor, []).append(agora)
        if len(self.vistos[valor]) >= self.n:
            self.vistos[valor] = []
            return True
        return False
