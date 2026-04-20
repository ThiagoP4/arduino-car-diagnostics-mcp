# 🚗 Arduino Car MCP Server

> **MCP Server** para diagnóstico e controle em tempo real do **Kit Arduino Robótica Iniciante da Eletrogate**, integrando IA (Gemini Antigravity / Claude) diretamente ao seu carrinho via USB.

---

## ✨ O que é este projeto?

Este projeto conecta uma **IA assistente** (como o Gemini Antigravity) ao seu carrinho Arduino através do protocolo **MCP (Model Context Protocol)**. Com isso, a IA consegue:

- 🔌 Detectar e conectar à porta serial USB do Arduino
- 📡 Receber dados em tempo real do carrinho
- 🛠️ Enviar comandos de diagnóstico e teste
- 🚙 Controlar os motores individualmente
- 📊 Executar relatórios completos de diagnóstico

Ao mesmo tempo, o sketch no Arduino também aceita controle **Bluetooth via HC-06**, permitindo uso do app joystick da Eletrogate **simultaneamente** com o MCP Server — sem conflito!

---

## 🗂️ Estrutura do Projeto

```
arduino/
├── src/
│   ├── index.ts                    # Servidor MCP — define as ferramentas expostas à IA
│   └── serial-manager.ts           # Gerenciamento de conexão serial (singleton)
├── arduino/
│   └── carrinho_diagnostico/
│       └── carrinho_diagnostico.ino  # Sketch a ser carregado no Arduino
├── dist/                           # Build gerado (TypeScript → JavaScript)
├── package.json
└── tsconfig.json
```

---

## 🔩 Hardware Necessário

| Componente | Quantidade |
|---|---|
| Arduino Uno (ou clone CH340) | 1 |
| Driver de motor L298N | 1 |
| Módulo Bluetooth HC-06 | 1 |
| 2x Motores DC com caixa de redução | 2 |
| Chassi de 2 rodas | 1 |
| Bateria (6–12V para os motores) | 1 |
| Cabo USB para Arduino | 1 |

---

## 🗺️ Mapeamento de Pinos (Pinout)

| Pino Arduino | Componente | Função |
|---|---|---|
| `D5` (PWM) | L298N — ENA | Velocidade do Motor Esquerdo |
| `D8` | L298N — IN1 | Direção do Motor Esquerdo |
| `D9` | L298N — IN2 | Direção do Motor Esquerdo |
| `D10` | L298N — IN3 | Direção do Motor Direito |
| `D11` | L298N — IN4 | Direção do Motor Direito |
| `D6` (PWM) | L298N — ENB | Velocidade do Motor Direito |
| `D3` | HC-06 TX | SoftwareSerial RX (Bluetooth) |
| `D4` | HC-06 RX | SoftwareSerial TX (Bluetooth) |
| `D2` | LED | Indicador visual |
| `5V` | HC-06 VCC | Alimentação do módulo BT |
| `GND` | HC-06 GND | Terra do módulo BT |

> ⚠️ O HC-06 usa **D3/D4** (SoftwareSerial), liberando **D0/D1** para comunicação USB com o MCP Server sem conflito.

---

## 🚀 Instalação e Configuração

### 1. Pré-requisitos

- [Node.js 20+](https://nodejs.org/)
- [Arduino IDE](https://www.arduino.cc/en/software)
- Drivers **CH340** (se seu Arduino Uno for um clone)

### 2. Instalar dependências e compilar

```bash
npm install
npm run build
```

### 3. Carregar o Sketch no Arduino

1. Abra o Arduino IDE
2. Carregue o arquivo `arduino/carrinho_diagnostico/carrinho_diagnostico.ino`
3. **Antes de fazer o upload**, remova os fios do HC-06 dos pinos D3 e D4 (o SoftwareSerial pode interferir)
4. Após o upload, reconecte os fios do HC-06
5. O Arduino enviará `ARDUINO_READY` assim que inicializar

### 4. Configurar o MCP no seu cliente de IA

Adicione ao arquivo de configuração MCP (ex: `mcp_config.json`):

```json
{
  "mcpServers": {
    "arduino-car-mcp": {
      "command": "node",
      "args": ["C:\\Users\\Thiago Silva\\Projetos\\arduino\\dist\\index.js"]
    }
  }
}
```

> 💡 Ajuste o caminho `args` de acordo com onde o projeto está no seu computador.

---

## 🛠️ Ferramentas MCP Disponíveis

Estas são as ferramentas que a IA pode utilizar para interagir com o Arduino:

| Ferramenta | Descrição |
|---|---|
| `list_ports` | Lista todas as portas seriais disponíveis no sistema |
| `connect_arduino` | Conecta ao Arduino em uma porta específica |
| `disconnect_arduino` | Encerra a conexão serial com o Arduino |
| `get_connection_status` | Retorna o status da conexão atual |
| `send_command` | Envia um comando e lê a resposta do Arduino |
| `test_motor` | Testa motor esquerdo, direito ou ambos |
| `run_full_diagnostics` | Executa diagnóstico completo e gera relatório |
| `get_kit_pinout` | Exibe o mapeamento oficial de pinos do kit |

---

## 📟 Protocolo Serial — Comandos do Arduino

O sketch aceita os seguintes comandos via USB (9600 baud):

### Diagnóstico e Controle

| Comando | Resposta / Ação |
|---|---|
| `PING` | `PONG` — Testa a comunicação |
| `STATUS` | Firmware, versão e pinos configurados |
| `GET_PINOUT` | Mapeamento completo de pinos |
| `STOP` | Para todos os motores imediatamente |

### Testes de Motor

| Comando | Ação |
|---|---|
| `TEST_MOTOR_L` | Testa motor esquerdo (frente → ré) |
| `TEST_MOTOR_R` | Testa motor direito (frente → ré) |
| `TEST_MOTORS` | Testa ambos os motores em sequência |
| `TEST_FORWARD` | Move para frente por 1,5 segundo |
| `TEST_BACKWARD` | Move para trás por 1,5 segundo |

### Controle de Velocidade

| Comando | Ação |
|---|---|
| `SET_SPEED_L:<0-255>` | Define velocidade do motor esquerdo |
| `SET_SPEED_R:<0-255>` | Define velocidade do motor direito |

### Direção (App Bluetooth)

| Comando | Ação |
|---|---|
| `F` / `FORWARD` | Avança |
| `B` / `BACKWARD` | Recua |
| `L` / `LEFT` | Curva à esquerda |
| `R` / `RIGHT` | Curva à direita |
| `S` / `X` | Para |

### Debug Bluetooth

| Comando | Ação |
|---|---|
| `DEBUG_ON` | Espiona o canal BT e exibe bytes no USB |
| `DEBUG_OFF` | Desativa o modo debug |
| `BT_STATS` | Exibe total de pacotes BT e últimos valores X/Y |

---

## 📡 Protocolo Bluetooth (App Eletrogate)

O app joystick da Eletrogate envia pacotes de **4 bytes**:

```
[ 255 ] [ botão ] [ X_raw ] [ Y_raw ]
  │         │        │         │
  │         │        └─ 0–255 (centro ≈ 124)
  │         └─ estado dos botões
  └─ marcador de início de pacote
```

O sketch converte os valores brutos:
- `X = X_raw - 124` → eixo horizontal (-124 a +131)
- `Y = 124 - Y_raw` → eixo vertical (-131 a +124)

**Lógica de movimento:**
- `Y > 1` → Frente (velocidade proporcional a `|Y| × 2`)
- `Y < -1` → Ré
- `X < -34` → Corta motor esquerdo (curva esquerda)
- `X > 34` → Corta motor direito (curva direita)

> 🔒 **Watchdog de segurança:** se o sinal Bluetooth sumir por mais de 500ms, os motores param automaticamente.

---

## 🔄 Como Funciona (Fluxo)

```
┌───────────────────┐        USB (Serial 9600)       ┌──────────────────────┐
│   IA Assistente   │ ◄────────────────────────────► │  Arduino Uno         │
│  (Gemini / Claude)│        via MCP Server           │  carrinho_diagnostico│
└───────────────────┘                                 └──────────┬───────────┘
                                                                 │
                                                    SoftwareSerial D3/D4
                                                                 │
                                                      ┌──────────▼───────────┐
                                                      │  HC-06 Bluetooth     │
                                                      │  App Eletrogate      │
                                                      └──────────────────────┘
```

---

## 🧪 Testando

Após carregar o sketch e iniciar o MCP, peça à IA:

```
"Conecte ao Arduino e execute um diagnóstico completo"
"Liste as portas seriais disponíveis"
"Teste o motor esquerdo"
"Mande o carrinho andar para frente por 1 segundo"
```

---

## 📦 Dependências

| Pacote | Versão | Uso |
|---|---|---|
| `@modelcontextprotocol/sdk` | ^1.10.2 | Protocolo MCP |
| `serialport` | ^12.0.0 | Comunicação serial USB |
| `@serialport/parser-readline` | ^12.0.0 | Parser de linhas seriais |
| `zod` | ^3.23.8 | Validação de parâmetros |

---

## 📝 Scripts NPM

```bash
npm run build   # Compila TypeScript → JavaScript (dist/)
npm run start   # Inicia o servidor MCP (produção)
npm run dev     # Modo desenvolvimento com ts-node
```

---

## 📜 Licença

Projeto de uso pessoal / educacional — Kit Robótica Iniciante da [Eletrogate](https://www.eletrogate.com/).
