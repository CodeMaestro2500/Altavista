# Ponte da portaria ALTAVISTA

Programa grátis que fica ligado no computador da portaria. Ele:
- olha as câmeras do DVR Intelbras (ou webcams USB);
- lê **placas** pela imagem (OCR, não precisa de câmera LPR);
- reconhece **rostos** de moradores que deram consentimento;
- avisa o sistema ALTAVISTA e a tela da portaria: "Unidade 999 — Ana Souza chegou — 1 pacote".

Se a ponte estiver desligada, a tela da portaria continua funcionando (correspondência, robô etc.). Só não chegam os avisos de câmera.

## 1. Instalar (uma vez)
1. Instale o **Python 3.11 ou mais novo** em python.org (marque *Add python.exe to PATH*).
2. Copie a pasta `portaria-ponte` para o computador (ex.: `C:\ALTAVISTA\portaria-ponte`).
3. Dê dois cliques em **install.bat**. Ele instala as bibliotecas, o Tesseract (leitor de placas), baixa os modelos de rosto e cria a chave de segurança.
4. Abra **config.yaml** no Bloco de Notas e preencha:
   - `apps_script_url`: o endereço do sistema que termina em `/exec`;
   - `portaria_chave`: a chave mostrada em *Portaria > Configuração* (só o admin vê);
   - `ponte_segredo`: o **segredo local da ponte**, gerado em *Portaria > Configuração* (botão Copiar). Sem ele a tela não vê câmeras nem avisos;
   - `origens_permitidas`: a **origem exata** do sistema, mostrada na mesma tela (ex.: `https://n-xxxx-0lu-script.googleusercontent.com`). Não use `*`: a ponte não aceita;
   - as câmeras (veja abaixo).
5. Dê dois cliques em **iniciar.bat**. Deixe a janela aberta (pode minimizar).
6. Para abrir sozinho quando ligar o computador: **iniciar_com_windows.bat** (para tirar: `remover_inicio_windows.bat`).

## 2. Achar o IP e o canal do DVR Intelbras
- No próprio DVR: *Menu > Rede* mostra o **IP** (ex.: 192.168.1.108). Ou use o programa grátis **IP Utility** da Intelbras.
- O **canal** é o número da câmera no DVR (câmera 1 = channel=1).
- Endereço da câmera:
  `rtsp://usuario:senha@IP:554/cam/realmonitor?channel=N&subtype=1`
  - `subtype=1` = imagem menor (mais leve). Para **placa**, se as letras saírem pequenas, use `subtype=0` (imagem principal).
- Teste antes no VLC: *Mídia > Abrir fluxo de rede* e cole o endereço.
- Senha com `@` ou `#`: troque por `%40` e `%23` no endereço.
- Webcam USB: em `fonte` coloque `0` (a primeira), `1` (a segunda)…

Tipos de câmera: `placa` (2 câmeras na garagem), `face` (2 câmeras no hall/portaria, rosto de frente, bem iluminado, a 1–3 m) e `livre` (só aparece na tela).
`roi` (opcional) diz qual pedaço da imagem olhar, ex.: `[0.2, 0.4, 0.6, 0.6]` = começa em 20% da largura e 40% da altura e pega 60% x 60%. Isso deixa a leitura mais rápida e evita ler placas da rua.

## 3. Cadastrar o rosto de um morador (com consentimento)
1. O consentimento é registrado **no sistema** (cadastro do morador > *Biometria facial: autorizo*), de preferência com termo assinado.
2. Na tela da portaria, botão *Cadastrar rosto*: o morador fica de frente para a webcam, tira 3 a 5 fotos.
3. A ponte confere com o sistema se há consentimento. Sem consentimento, ela **recusa**.
4. Só fica guardado um "resumo numérico" do rosto, **criptografado**, neste computador. As fotos não são gravadas.

## 4. LGPD — o que fica onde
- Rosto: **nunca** vai para o Google nem para a internet. Fica em `dados\rostos.dat`, criptografado. A chave fica protegida pelo **Windows (DPAPI)** em `dados\chave_rostos.dpapi`: só abre neste computador e neste usuário do Windows. Se existir o arquivo antigo `chave_rostos.key`, a ponte migra sozinha e o apaga (log "Chave migrada").
- Se o morador revogar o consentimento ou sair do cadastro, a ponte apaga o rosto sozinha em até 5 minutos.
- Placa: o sistema recebe a placa e uma foto pequena do carro (até 60 KB).
- **Não copie** a pasta `dados` para pen drive nem para outro computador. Se o computador for trocado, cadastre os rostos de novo.
- Quem tem acesso ao computador da portaria deve ter usuário e senha do Windows.

## 5. Se cair / problemas comuns
| O que aparece | O que fazer |
|---|---|
| Tela mostra "Ponte da portaria desligada" | Veja se a janela da ponte está aberta. Se não, rode `iniciar.bat`. |
| "Camera cam1 nao abriu" no log | Confira IP/senha/canal no VLC. A ponte tenta de novo sozinha a cada 2–30 s. |
| "Servidor fora do ar" | Internet caiu. A ponte guarda até 500 avisos e reenvia quando voltar. |
| "Ping recusado: chave" | A chave da portaria foi trocada. Copie a nova para o `config.yaml`. |
| Placa errada | Ajuste `roi`, use `subtype=0`, suba `placa_confianca`. |
| Rosto confundido | Suba `face_reconhecimento` (ex.: 0.45) e recadastre com mais fotos. |
| Reconhecimento facial desligado | Rode de novo `python baixar_modelos.py` dentro da pasta (com internet). |
| "modelo diferente do oficial" | O arquivo do modelo foi trocado ou corrompido. Apague a pasta `modelos` e rode `python baixar_modelos.py`. |
| Tela sem câmeras / "Segredo local errado" no log | Copie de novo o `ponte_segredo` da Configuração da portaria para o `config.yaml` e reinicie. |
| "Origem recusada" no log | Copie de novo a origem exata da Configuração da portaria para `origens_permitidas`. |
| "O cofre de rostos não abre neste computador" | A pasta `dados` veio de outro PC/usuário. Apague `dados\rostos.dat` e cadastre os rostos de novo. |

Registro de tudo: pasta `logs\ponte.log` (guarda os 5 últimos arquivos de 1 MB). Senhas de câmera não aparecem no log.

Conferir instalação: `python -m ponte --config config.yaml --verificar`
Testar sem câmeras (fotos/vídeos numa pasta `teste`): `testar_com_pasta.bat`. Só nesse modo (`--teste`) a ponte aceita também páginas em `http://localhost:<porta>` ou `http://127.0.0.1:<porta>`; na portaria, nunca.

Sem internet, os eventos ficam em `dados/fila_offline.json` (até 500, sem foto de rosto) e são reenviados com a hora original quando o servidor volta, mesmo depois de reiniciar o PC. O que passa de 24 h é descartado com log.

## 6. Para o técnico
- Escuta só em `127.0.0.1:8790`: `GET /saude`, `GET /cam/<id>.mjpg`, `GET /eventos` (SSE), `POST /rosto`, `DELETE /rosto/MR-NNNN`. CORS só para a origem exata do `config.yaml`, com `Access-Control-Allow-Private-Network: true`.
- Em toda rota: `Host` tem de ser `127.0.0.1:<porta>`/`localhost:<porta>` (senão 421), Origin fora da lista → 403, segredo local (`X-Ponte`, ou `?k=` só em /eventos e /cam) errado → 401 (429 depois de 20 erros/min; o certo sempre passa). `/saude` sem segredo só diz `{ok, versao}`. Detalhes: `CONTRATO_v2.md`.
- `POST /rosto` exige o `token_rosto` do sync (uso único) e o consentimento. Corpo: `Content-Length` válido (400) e até 8 MB (413); timeout de socket 15 s.
- Fala com o Apps Script só por `doPost` (`portaria_evento`, `portaria_ping`, `portaria_sync`, `portaria_rosto_usado`): a chave nunca vai na URL.
- Limites: 20 eventos/min por câmera; placa parada sobe no máximo a cada 30 min.
- Modelos: YuNet + SFace (OpenCV Zoo), conferidos pelo sha256 oficial (`modelos.sha256.json`) ao baixar e ao iniciar. Placa: OpenCV + Tesseract com correção por posição (ABC1234 / ABC1D23).
- Testes: `python -m pytest -q tests`.
