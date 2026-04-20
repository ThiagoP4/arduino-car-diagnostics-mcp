import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { serialManager } from "./serial-manager.js";

// =============================================
// DEFINIÇÃO DAS FERRAMENTAS MCP
// =============================================

const TOOLS: Tool[] = [
  {
    name: "list_ports",
    description:
      "Lista todas as portas seriais disponíveis no sistema. Use para descobrir em qual porta o Arduino está conectado (ex: COM3, COM4...).",
    inputSchema: {
      type: "object",
      properties: {},
      required: [],
    },
  },
  {
    name: "connect_arduino",
    description:
      "Conecta ao Arduino na porta serial especificada. Após conectar, o Arduino enviará 'ARDUINO_READY'. Baudrate padrão: 9600.",
    inputSchema: {
      type: "object",
      properties: {
        port: {
          type: "string",
          description:
            "Porta serial, ex: COM3 no Windows ou /dev/ttyUSB0 no Linux/Mac",
        },
        baudRate: {
          type: "number",
          description: "Velocidade da comunicação serial. Padrão: 9600",
        },
      },
      required: ["port"],
    },
  },
  {
    name: "disconnect_arduino",
    description: "Desconecta do Arduino atualmente conectado.",
    inputSchema: {
      type: "object",
      properties: {},
      required: [],
    },
  },
  {
    name: "get_connection_status",
    description: "Retorna o status da conexão atual com o Arduino.",
    inputSchema: {
      type: "object",
      properties: {},
      required: [],
    },
  },
  {
    name: "send_command",
    description: `Envia um comando para o Arduino e lê a resposta.
Comandos disponíveis no sketch de diagnóstico:
  PING         → Retorna PONG (testa comunicação)
  STATUS       → Retorna versão e configuração dos pinos
  GET_PINOUT   → Mostra mapeamento de pinos do kit
  TEST_MOTOR_L → Testa motor esquerdo (frente + ré)
  TEST_MOTOR_R → Testa motor direito (frente + ré)
  TEST_MOTORS  → Testa ambos os motores
  TEST_FORWARD → Move para frente por 1 segundo
  TEST_BACKWARD→ Move para trás por 1 segundo
  STOP         → Para todos os motores`,
    inputSchema: {
      type: "object",
      properties: {
        command: {
          type: "string",
          description: "Comando a enviar ao Arduino",
        },
        timeoutMs: {
          type: "number",
          description:
            "Tempo máximo de espera pela resposta em ms. Padrão: 3000. Para testes de motor use 7000+.",
        },
      },
      required: ["command"],
    },
  },
  {
    name: "test_motor",
    description:
      "Testa um ou ambos os motores do carrinho. O motor vai girar para frente e para trás durante o teste (~3 segundos cada). Reporta se os motores responderam corretamente.",
    inputSchema: {
      type: "object",
      properties: {
        motor: {
          type: "string",
          enum: ["left", "right", "both"],
          description:
            "Qual motor testar: 'left' (esquerdo), 'right' (direito) ou 'both' (ambos)",
        },
      },
      required: ["motor"],
    },
  },
  {
    name: "run_full_diagnostics",
    description:
      "Executa um diagnóstico completo do carrinho Arduino: testa comunicação serial, status dos pinos, e ambos os motores. Retorna um relatório detalhado com possíveis problemas e sugestões de correção.",
    inputSchema: {
      type: "object",
      properties: {},
      required: [],
    },
  },
  {
    name: "get_kit_pinout",
    description:
      "Retorna o mapeamento de pinos oficial do Kit Arduino Robótica Iniciante da Eletrogate, com instruções de ligação do L298N, HC-06 e motores.",
    inputSchema: {
      type: "object",
      properties: {},
      required: [],
    },
  },
];

// =============================================
// LÓGICA DE ANÁLISE DOS RESULTADOS
// =============================================

function analyzeMotorResponse(motor: string, lines: string[]): string {
  const hasBegin =
    lines.some((l) => l.includes("BEGIN")) ||
    lines.some((l) => l.includes("MOTOR_L") || l.includes("MOTOR_R"));

  if (!hasBegin && lines.length === 0) {
    return `⚠️  Motor(es): Sem resposta do Arduino.
Verifique:
  → O sketch de diagnóstico está carregado no Arduino?
  → O Arduino está ligado e conectado via USB?
  → A velocidade serial está em 9600 baud?`;
  }

  const issues: string[] = [];
  const ok: string[] = [];

  if (motor === "left" || motor === "both") {
    const hasL = lines.some((l) => l.includes("MOTOR_L"));
    if (hasL) {
      ok.push("✅ Motor Esquerdo: Respondeu ao teste");
    } else {
      issues.push("❌ Motor Esquerdo: Não respondeu");
      issues.push(
        "   → Verifique: ENA→D5, IN1→D8, IN2→D9 e alimentação do L298N"
      );
    }
  }

  if (motor === "right" || motor === "both") {
    const hasR = lines.some((l) => l.includes("MOTOR_R"));
    if (hasR) {
      ok.push("✅ Motor Direito: Respondeu ao teste");
    } else {
      issues.push("❌ Motor Direito: Não respondeu");
      issues.push(
        "   → Verifique: ENB→D6, IN3→D10, IN4→D11 e alimentação do L298N"
      );
    }
  }

  return [...ok, ...issues].join("\n");
}

function getKitPinoutText(): string {
  return `
📌 MAPEAMENTO DE PINOS — Kit Robótica Iniciante Eletrogate
${"═".repeat(58)}

🔷 MOTOR DRIVER L298N → ARDUINO UNO
  ┌─────────────┬──────────────────────────────────────┐
  │ L298N       │ Arduino                              │
  ├─────────────┼──────────────────────────────────────┤
  │ ENA (PWM)   │ Pino D5  → Motor Esquerdo (velocidade)│
  │ IN1         │ Pino D8  → Motor Esquerdo (direção)  │
  │ IN2         │ Pino D9  → Motor Esquerdo (direção)  │
  │ IN3         │ Pino D10 → Motor Direito (direção)   │
  │ IN4         │ Pino D11 → Motor Direito (direção)   │
  │ ENB (PWM)   │ Pino D6  → Motor Direito (velocidade)│
  │ GND         │ GND                                  │
  └─────────────┴──────────────────────────────────────┘

🔷 MÓDULO BLUETOOTH HC-06 → ARDUINO UNO
  ┌─────────────┬──────────────────────────────────────┐
  │ HC-06       │ Arduino                              │
  ├─────────────┼──────────────────────────────────────┤
  │ TX          │ Pino D0 (RX)   ⚠️ Desconectar no upload│
  │ RX          │ Pino D1 (TX)   ⚠️ Desconectar no upload│
  │ VCC         │ 5V                                   │
  │ GND         │ GND                                  │
  └─────────────┴──────────────────────────────────────┘

🔷 ALIMENTAÇÃO
  ┌─────────────────────────────────────────────────────┐
  │ L298N VCC    ← Bateria 6V-12V (4-8x pilhas AA)     │
  │ L298N GND    ← Bateria GND (comum com Arduino GND) │
  │ L298N 5V Out → Pode alimentar o Arduino (se jumper │
  │               estiver conectado)                   │
  │ Motor A      ← L298N OUT1 e OUT2                   │
  │ Motor B      ← L298N OUT3 e OUT4                   │
  └─────────────────────────────────────────────────────┘

⚠️  AVISOS IMPORTANTES:
  1. Retire o HC-06 dos pinos D0/D1 ANTES de fazer upload de código!
  2. O L298N precisa de tensão SEPARADA para os motores (≥6V)
  3. O GND do Arduino e do L298N DEVEM ser conectados juntos
  4. Verifique o jumper de 5V do L298N (desconecte se usar fonte externa)
`.trim();
}

// =============================================
// SERVIDOR MCP
// =============================================

const server = new Server(
  { name: "arduino-car-mcp", version: "1.0.0" },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: TOOLS,
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args = {} } = request.params;

  try {
    switch (name) {
      // ------------------------------------------
      case "list_ports": {
        const ports = await serialManager.listPorts();
        if (ports.length === 0) {
          return {
            content: [
              {
                type: "text",
                text: "Nenhuma porta serial encontrada.\n→ Verifique se o Arduino está conectado via USB e os drivers estão instalados.",
              },
            ],
          };
        }
        return {
          content: [
            {
              type: "text",
              text: `🔌 ${ports.length} porta(s) serial(is) encontrada(s):\n\n${ports.map((p, i) => `  ${i + 1}. ${p}`).join("\n")}\n\nUse connect_arduino com a porta do Arduino (geralmente CH340 ou USB Serial).`,
            },
          ],
        };
      }

      // ------------------------------------------
      case "connect_arduino": {
        const { port, baudRate = 9600 } = args as {
          port: string;
          baudRate?: number;
        };

        await serialManager.connect(port, baudRate);

        // Aguarda o Arduino reiniciar e enviar ARDUINO_READY
        await new Promise((r) => setTimeout(r, 2500));
        const lines = await serialManager.readLines(500);

        const isReady = lines.some((l) => l.includes("ARDUINO_READY"));

        return {
          content: [
            {
              type: "text",
              text: [
                isReady
                  ? `✅ Conectado em ${port} (${baudRate} baud) — Arduino pronto!`
                  : `⚠️  Conectado em ${port}, mas não recebeu ARDUINO_READY.\n   Verifique se o sketch de diagnóstico está carregado.`,
                lines.length > 0
                  ? `\nMensagens do Arduino:\n${lines.map((l) => `  ${l}`).join("\n")}`
                  : "\n(Nenhuma mensagem recebida ainda)",
              ].join(""),
            },
          ],
        };
      }

      // ------------------------------------------
      case "disconnect_arduino": {
        if (!serialManager.isConnected()) {
          return {
            content: [{ type: "text", text: "Não há conexão ativa." }],
          };
        }
        const port = serialManager.getPort();
        await serialManager.disconnect();
        return {
          content: [
            { type: "text", text: `✅ Desconectado de ${port}.` },
          ],
        };
      }

      // ------------------------------------------
      case "get_connection_status": {
        if (!serialManager.isConnected()) {
          return {
            content: [
              {
                type: "text",
                text: "❌ Status: Desconectado\nUse list_ports para descobrir a porta e connect_arduino para conectar.",
              },
            ],
          };
        }
        return {
          content: [
            {
              type: "text",
              text: `✅ Status: Conectado\nPorta: ${serialManager.getPort()}`,
            },
          ],
        };
      }

      // ------------------------------------------
      case "send_command": {
        const { command, timeoutMs = 3000 } = args as {
          command: string;
          timeoutMs?: number;
        };

        if (!serialManager.isConnected()) {
          return {
            content: [
              {
                type: "text",
                text: "❌ Não conectado ao Arduino. Use connect_arduino primeiro.",
              },
            ],
          };
        }

        const response = await serialManager.sendAndRead(
          command.toUpperCase(),
          timeoutMs
        );

        return {
          content: [
            {
              type: "text",
              text: `📤 Comando: ${command.toUpperCase()}\n📥 Resposta (${response.length} linha(s)):\n${response.length > 0 ? response.map((l) => `  ${l}`).join("\n") : "  (sem resposta)"}`,
            },
          ],
        };
      }

      // ------------------------------------------
      case "test_motor": {
        const { motor } = args as { motor: "left" | "right" | "both" };

        if (!serialManager.isConnected()) {
          return {
            content: [
              {
                type: "text",
                text: "❌ Não conectado ao Arduino. Use connect_arduino primeiro.",
              },
            ],
          };
        }

        const cmdMap = {
          left: "TEST_MOTOR_L",
          right: "TEST_MOTOR_R",
          both: "TEST_MOTORS",
        };

        const motorLabel = {
          left: "Esquerdo",
          right: "Direito",
          both: "Ambos",
        };

        // Testes de motor levam ~4-8 segundos
        const timeoutMs = motor === "both" ? 9000 : 5000;
        const response = await serialManager.sendAndRead(
          cmdMap[motor],
          timeoutMs
        );
        const analysis = analyzeMotorResponse(motor, response);

        return {
          content: [
            {
              type: "text",
              text: [
                `🔧 Teste de Motor — ${motorLabel[motor]}`,
                "─".repeat(40),
                "",
                "📟 Saída do Arduino:",
                response.length > 0
                  ? response.map((l) => `  ${l}`).join("\n")
                  : "  (sem resposta)",
                "",
                "📊 Análise:",
                analysis,
              ].join("\n"),
            },
          ],
        };
      }

      // ------------------------------------------
      case "run_full_diagnostics": {
        if (!serialManager.isConnected()) {
          return {
            content: [
              {
                type: "text",
                text: "❌ Não conectado ao Arduino. Use connect_arduino primeiro.",
              },
            ],
          };
        }

        const report: string[] = [
          "🔍 DIAGNÓSTICO COMPLETO — Kit Robótica Iniciante Eletrogate",
          "═".repeat(60),
        ];

        // 1. Teste de Ping
        report.push("\n📡 1. Comunicação Serial (PING):");
        const pingResp = await serialManager.sendAndRead("PING", 2000);
        if (pingResp.some((l) => l.includes("PONG"))) {
          report.push("  ✅ Comunicação OK — Arduino respondeu ao PING");
        } else {
          report.push("  ❌ Sem resposta ao PING");
          report.push(
            "     → Verifique se o sketch de diagnóstico está carregado"
          );
          report.push("     → Confirme que a velocidade serial é 9600 baud");
          report.push("     → O HC-06 está desconectado dos pinos D0/D1?");
        }

        // 2. Status
        report.push("\n📊 2. Status do Sistema:");
        const statusResp = await serialManager.sendAndRead("STATUS", 2000);
        const statusLines = statusResp.filter(
          (l) => l && !l.includes("BEGIN") && !l.includes("END")
        );
        if (statusLines.length > 0) {
          statusLines.forEach((l) => report.push(`  • ${l}`));
        } else {
          report.push(
            "  ⚠️  Sem dados de status (sketch de diagnóstico carregado?)"
          );
        }

        // 3. Teste Motor Esquerdo
        report.push("\n⚙️  3. Motor Esquerdo:");
        const motorLResp = await serialManager.sendAndRead(
          "TEST_MOTOR_L",
          5000
        );
        const motorLAnalysis = analyzeMotorResponse("left", motorLResp);
        report.push(
          motorLAnalysis
            .split("\n")
            .map((l) => `  ${l}`)
            .join("\n")
        );

        // 4. Teste Motor Direito
        report.push("\n⚙️  4. Motor Direito:");
        const motorRResp = await serialManager.sendAndRead(
          "TEST_MOTOR_R",
          5000
        );
        const motorRAnalysis = analyzeMotorResponse("right", motorRResp);
        report.push(
          motorRAnalysis
            .split("\n")
            .map((l) => `  ${l}`)
            .join("\n")
        );

        // 5. Resumo
        const hasErrors = report.some((l) => l.includes("❌"));
        report.push("\n" + "═".repeat(60));
        report.push(
          hasErrors
            ? "⚠️  Diagnóstico concluído com problemas. Verifique os itens marcados com ❌."
            : "✅ Diagnóstico concluído — Nenhum problema detectado!"
        );

        return {
          content: [{ type: "text", text: report.join("\n") }],
        };
      }

      // ------------------------------------------
      case "get_kit_pinout": {
        return {
          content: [{ type: "text", text: getKitPinoutText() }],
        };
      }

      // ------------------------------------------
      default:
        return {
          content: [{ type: "text", text: `Ferramenta desconhecida: ${name}` }],
          isError: true,
        };
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return {
      content: [{ type: "text", text: `❌ Erro: ${msg}` }],
      isError: true,
    };
  }
});

// =============================================
// INICIALIZAÇÃO
// =============================================

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  process.stderr.write(
    "🚗 Arduino Car MCP Server v1.0.0 iniciado (aguardando conexão...)\n"
  );
}

main().catch((err) => {
  process.stderr.write(`Erro fatal: ${err.message}\n`);
  process.exit(1);
});
