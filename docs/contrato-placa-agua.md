# Contrato da placa da água (Waveshare ESP32-P4) → ALTAVISTA

Este documento é para quem for programar a placa. Ela lê o nível das caixas d'água e da cisterna e o estado das bombas, e envia esses dados ao sistema.

**Comando de bomba:** nesta versão o sistema só lê. Ligar e desligar bombas pelo sistema fica para a próxima etapa.

## Endereço e segurança

- **Método:** `POST` para o endereço `/exec` do Apps Script, o mesmo usado pela ponte da portaria. Corpo em JSON, `Content-Type: application/json`. O Google responde com um redirecionamento 302, então siga os redirecionamentos (no ESP-IDF/Arduino: `setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS)`).
- **Chave:** campo `chave`, com 40 caracteres.
  - Quem gera ou troca a chave é o gestor, em **Portaria › Configuração › Placa da água (ESP32-P4)**. A chave aparece uma única vez.
  - Guarde a chave na NVS da placa. Não deixe a chave escrita no código nem em logs.
- **Ordem de conferência no servidor**, igual à da ponte:
  1. A chave é conferida primeiro, em tempo constante.
  2. Chave errada recebe `{"ok":false,"erro":"chave"}`. Depois de 30 tentativas erradas em 10 minutos, as próximas erradas recebem `"bloqueado"`. A chave certa continua funcionando.
  3. Há um limite de **12 envios por minuto**, somando todas as ações. O excesso recebe `{"ok":false,"erro":"limite","descartado":true}` e é registrado nos Logs uma única vez.
  4. A hora do evento (`em`) é validada. Ela é aceita se estiver entre 24 horas atrás e 2 minutos à frente do relógio do servidor. Fora disso, o servidor grava com a hora de chegada e registra um log AVISO.
- **Intervalo recomendado:**
  - 1 leitura (`agua_leitura`) por minuto.
  - Se não houver leitura, 1 `agua_ping` por minuto.
  - Sem nenhum envio por mais de **10 minutos**, o sistema mostra o aviso "Sensor sem sinal" e avisa o zelador, o síndico e o gestor por e-mail.

## IDs

Os IDs saem do cadastro em **Água e bombas › Cadastro**, feito pelo gestor:

- reservatórios: `RS-01`, `RS-02`…
- bombas: `BB-01`, `BB-02`…

Marque **"Lido pela placa ESP32-P4"** em cada item que a placa envia. Só os itens marcados entram no aviso de "sem sinal".

Um ID que não está cadastrado (ou que está inativo) é ignorado. Ele volta na resposta em `ignorados` e fica registrado nos Logs.

## 1. `agua_leitura`

```json
{
  "acao": "agua_leitura",
  "chave": "<40 caracteres>",
  "dispositivo": "esp32p4-01",
  "versao": "1.0.0",
  "em": "2026-12-26T19:30:00-03:00",
  "reservatorios": [
    { "id": "RS-01", "pct": 78.5 },
    { "id": "RS-03", "litros": 32800 }
  ],
  "bombas": [
    { "id": "BB-01", "ligada": true, "pressao_bar": 7.2 },
    { "id": "BB-02", "ligada": false }
  ]
}
```

| Campo | Regra |
|---|---|
| `dispositivo` | Opcional. Até 40 caracteres `[A-Za-z0-9_.-]`. Aparece na tela e nos Ajustes. |
| `versao` | Opcional. Até 20 caracteres. |
| `em` | Opcional. ISO 8601 com fuso, ou milissegundos desde 1970. Sem `em`, vale a hora de chegada. |
| `reservatorios[]` | Até 20 itens. Envie `pct` (0 a 100) **ou** `litros`. Com `litros`, o servidor converte usando a capacidade cadastrada. |
| `bombas[]` | Até 20 itens. `ligada` precisa ser `true` ou `false` (booleano). `pressao_bar` é opcional, de 0 a 100. |

**Resposta**

```json
{ "ok": true, "gravados": 2, "recebidos": 4, "ignorados": ["RS-99"], "erros": ["RS-02: nível inválido"], "agora": "26/12/2026 19:30" }
```

- `gravados` pode ser menor que `recebidos`, e isso é normal:
  - O nível é guardado no histórico no máximo a cada 10 minutos por reservatório, a não ser que mude 2 pontos ou mais. O valor na tela é sempre o último recebido.
  - Para as bombas, o sistema grava só as mudanças, isto é, quando a bomba ligou ou desligou. Enviar `ligada:true` a cada minuto não enche a planilha.
- Um item com valor inválido volta em `erros`, e os outros itens do envio são gravados normalmente.
- Um envio sem nenhum item recebe `{"ok":false,"erro":"vazio"}`.

## 2. `agua_ping`

```json
{ "acao": "agua_ping", "chave": "<40 caracteres>", "dispositivo": "esp32p4-01", "versao": "1.0.0", "rssi": -61 }
```

Resposta: `{ "ok": true, "agora": "26/12/2026 19:30", "intervalo_s": 60 }`. A placa deve usar `intervalo_s` como intervalo entre envios.

## Erros possíveis

| `erro` | O que fazer |
|---|---|
| `json` | O corpo não é um JSON válido. |
| `acao` | Use `agua_leitura` ou `agua_ping`. |
| `chave` / `bloqueado` | Confira a chave gravada na NVS. Se o gestor trocou a chave, grave a nova. |
| `limite` | Diminua a frequência para 1 envio por minuto. |
| `vazio` | Envie pelo menos um reservatório ou uma bomba. |
| `interno` | Tente de novo no próximo ciclo. O erro fica nos Logs do sistema. |

## Sem rede (recomendado)

- Guarde as leituras numa fila local e reenvie cada uma com o `em` original.
- Leituras com mais de 24 horas não são aceitas com a hora original: o servidor usa a hora de chegada.
- Respeite o limite de 12 envios por minuto ao esvaziar a fila.

## O que o sistema faz com os dados

- O % da caixa no topo da portaria é o total da reserva: litros somados ÷ capacidade somada.
- Gráficos de 24 horas e 30 dias, e o consumo do dia, calculado pelas quedas de nível nos reservatórios superiores.
- Avisos na tela e por e-mail (MailApp, grátis), uma vez para cada ocorrência:
  - nível abaixo do alerta do reservatório (o padrão é 30%);
  - bomba ligada há mais de 40 minutos seguidos;
  - bomba que não ligou até 1 hora depois do horário esperado;
  - sensor sem sinal há 10 minutos.
- Teste com curl: `curl -L -H "Content-Type: application/json" -d '{"acao":"agua_ping","chave":"…"}' "https://script.google.com/macros/s/<ID>/exec"`
