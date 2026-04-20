/**
 * ============================================================
 * SKETCH DE DIAGNÓSTICO — Kit Robótica Iniciante Eletrogate
 * ============================================================
 * 
 * Carregue este sketch no Arduino ANTES de usar o MCP Server.
 * 
 * Com HC-06 em D3/D4 (SoftwareSerial), o MCP Server via USB
 * e o App Bluetooth funcionam SIMULTANEAMENTE sem conflito!
 * 
 * Pinout do Kit:
 *   L298N ENA  → D5  (PWM - Motor Esquerdo velocidade)
 *   L298N IN1  → D8  (Motor Esquerdo direção)
 *   L298N IN2  → D9  (Motor Esquerdo direção)
 *   L298N IN3  → D10 (Motor Direito direção)
 *   L298N IN4  → D11 (Motor Direito direção)
 *   L298N ENB  → D6  (PWM - Motor Direito velocidade)
 *   HC-06 TX   → D3  (SoftwareSerial RX)
 *   HC-06 RX   → D4  (SoftwareSerial TX)
 *   HC-06 VCC  → 5V
 *   HC-06 GND  → GND
 *   LED        → D2
 * ============================================================
 */

// O Bluetooth funcionará via HARDWARE SERIAL (Pinos 0 e 1 nativos).
// OTX do HC-06 no RX(0) e o RX do HC-06 no TX(1).
// NÃO se esqueça de remover os fios 0 e 1 antes de fazer Upload!

// === PINOS DOS MOTORES (L298N) ===
const int ENA = 5;    // Enable Motor A (PWM) - lado ESQUERDO
const int IN1 = 8;    // Input 1 Motor A
const int IN2 = 9;    // Input 2 Motor A
const int IN3 = 10;   // Input 1 Motor B
const int IN4 = 11;   // Input 2 Motor B
const int ENB = 6;    // Enable Motor B (PWM) - lado DIREITO

// === CONFIGURAÇÕES DE TESTE ===
const int TEST_SPEED    = 180;   // Velocidade de teste (0–255)
const int TEST_DURATION = 1500;  // Duração do teste em ms
const int PAUSE         = 400;   // Pausa entre testes em ms

// === BUFFERS DE COMANDO SERIAL ===
String inputBuffer   = "";   // USB (MCP)
bool commandComplete = false;
bool debugMode = false;      // Espiona BT no USB quando ativo

// === PROTOCOLO JOYSTICK (App Eletrogate) ===
// Pacote de 4 bytes: [255][botão][X_raw][Y_raw]
int btPacket[4]  = {0, 0, 0, 0};
int btPacketIdx  = 0;        // 0 = aguardando 0xFF; 1-3 = preenchendo
unsigned long packetCount = 0; // Total de pacotes recebidos
int lastX = 0, lastY = 0;     // Ultimos valores do joystick
unsigned long lastPacketTime = 0; // Para watchdog de segurança

const unsigned long DEBOUNCE_MS = 20; // 20ms é tempo suficiente para outro pacote num stream real
static int previousX = 0;
static int previousY = 0;
static unsigned long timeSinceLast = 0;

void setup() {
  // A porta Serial nativa vai escutar tanto o PC quanto o seu módulo Bluetooth!
  Serial.begin(9600);

  // Configura pinos do L298N como saída
  pinMode(ENA, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);
  pinMode(ENB, OUTPUT);
  pinMode(2, OUTPUT);       // LED

  // Garante que os motores começam parados
  stopMotors();

  // Sinaliza ao MCP que o Arduino está pronto
  Serial.println("ARDUINO_READY");
  Serial.println("Kit Robotica Iniciante - Modo Diagnostico v1.0");
}

// ============================================================
void loop() {
  // --- Canal Bluetooth ou PC (Porta 0 Nativa) ---
  // Protocolo: [255][botão][X_raw (0-255)][Y_raw (0-255)]
  while (Serial.available() > 0) {
    int rawByte = Serial.read(); // int para capturar 0-255 corretamente!

    // Ignoramos a parte de USB textual se recebermos os bytes do app (255)
    if (rawByte == 255) {
      btPacketIdx = 1;
      btPacket[0] = 255;
    } else if (btPacketIdx >= 1 && btPacketIdx <= 3) {
      btPacket[btPacketIdx] = rawByte;
      btPacketIdx++;

      if (btPacketIdx == 4) {
        bool pacoteRuido = (btPacket[1] == 0 && btPacket[2] == 0 && btPacket[3] == 0);

        if (!pacoteRuido) {
          int X   = btPacket[2] - 124;
          int Y   = 124 - btPacket[3];
          int btn = btPacket[1];

          if (btn == 0) {
            handleJoystick(X, Y, btn);
          }
        }
        btPacketIdx = 0;
      }
    }
  }
}

// ============================================================
// CONTROLE POR JOYSTICK
// X = eixo horizontal (-124 a +131), Y = eixo vertical (-131 a +124)
// Y > 0 = frente, Y < 0 = ré, X < -34 = esquerda, X > 34 = direita
// ============================================================
void handleJoystick(int X, int Y, int button) {
  packetCount++;
  lastX = X;
  lastY = Y;
  lastPacketTime = millis(); // Atualiza watchdog
  int speed = constrain(abs(Y * 2), 0, 255);

  if (Y > 1) {           // -- Frente --
    analogWrite(ENA, speed);
    digitalWrite(IN1, HIGH);
    digitalWrite(IN2, LOW);
    analogWrite(ENB, speed);
    digitalWrite(IN3, HIGH);
    digitalWrite(IN4, LOW);

  } else if (Y < -1) {  // -- Ré --
    analogWrite(ENA, speed);
    digitalWrite(IN1, LOW);
    digitalWrite(IN2, HIGH);
    analogWrite(ENB, speed);
    digitalWrite(IN3, LOW);
    digitalWrite(IN4, HIGH);

  } else {               // -- Parado (joystick centrado) --
    stopMotors();
    return;              // Sem curva se parado
  }

  // Ajuste de curva: corta o motor do lado da curva
  if (X < -34) {         // Curva esquerda
    analogWrite(ENA, 0);
  } else if (X > 34) {   // Curva direita
    analogWrite(ENB, 0);
  }
}

// ============================================================
// ROTEADOR DE COMANDOS
// port = Serial (USB/MCP) ou btSerial (Bluetooth/App)
// ============================================================
void processCommand(String cmd, Stream &port) {

  // ── DIREÇÃO (App Bluetooth) ─────────────────────────
  if (cmd == "F" || cmd == "FORWARD") {
    setMotorLeft(TEST_SPEED, true);
    setMotorRight(TEST_SPEED, true);
    port.println("OK:FORWARD");

  } else if (cmd == "B" || cmd == "BACKWARD") {
    setMotorLeft(TEST_SPEED, false);
    setMotorRight(TEST_SPEED, false);
    port.println("OK:BACKWARD");

  } else if (cmd == "L" || cmd == "LEFT") {
    setMotorLeft(TEST_SPEED / 2, false);  // esquerdo pra tras
    setMotorRight(TEST_SPEED, true);       // direito pra frente
    port.println("OK:LEFT");

  } else if (cmd == "R" || cmd == "RIGHT") {
    setMotorLeft(TEST_SPEED, true);        // esquerdo pra frente
    setMotorRight(TEST_SPEED / 2, false); // direito pra tras
    port.println("OK:RIGHT");

  } else if (cmd == "S" || cmd == "STOP" || cmd == "X") {
    stopMotors();
    port.println("OK:STOP");

  // ── DEBUG ──────────────────────────────────────────
  } else if (cmd == "DEBUG_ON") {
    debugMode = true;
    Serial.println("DEBUG:ON — espionando BT no USB");
    port.println("OK:DEBUG_ON");

  } else if (cmd == "DEBUG_OFF") {
    debugMode = false;
    Serial.println("DEBUG:OFF");
    port.println("OK:DEBUG_OFF");

  // ── DIAGNÓSTICO (MCP) ──────────────────────────────
  } else if (cmd == "BT_STATS") {
    port.print("BT_PACKETS:");
    port.println(packetCount);
    port.print("LAST_X:");
    port.println(lastX);
    port.print("LAST_Y:");
    port.println(lastY);

  } else if (cmd == "PING") {
    port.println("PONG");

  } else if (cmd == "STATUS") {
    printStatus(port);

  } else if (cmd == "GET_PINOUT") {
    printPinout(port);

  } else if (cmd == "TEST_MOTOR_L") {
    testMotorLeft(port);

  } else if (cmd == "TEST_MOTOR_R") {
    testMotorRight(port);

  } else if (cmd == "TEST_MOTORS") {
    testBothMotors(port);

  } else if (cmd == "TEST_FORWARD") {
    testForward(port);

  } else if (cmd == "TEST_BACKWARD") {
    testBackward(port);

  } else if (cmd == "STOP") {
    stopMotors();
    port.println("MOTORS_STOPPED");

  } else if (cmd.startsWith("SET_SPEED_L:")) {
    int spd = cmd.substring(12).toInt();
    spd = constrain(spd, 0, 255);
    setMotorLeft(spd, true);
    port.print("SPEED_L_SET:");
    port.println(spd);

  } else if (cmd.startsWith("SET_SPEED_R:")) {
    int spd = cmd.substring(12).toInt();
    spd = constrain(spd, 0, 255);
    setMotorRight(spd, true);
    port.print("SPEED_R_SET:");
    port.println(spd);

  } else {
    port.print("ERROR:UNKNOWN_COMMAND:");
    port.println(cmd);
  }
}

// ============================================================
// STATUS E PINOUT
// ============================================================
void printStatus(Stream &port) {
  port.println("STATUS_BEGIN");
  port.println("FIRMWARE:v1.1");
  port.println("KIT:Robotica_Iniciante_Eletrogate");
  port.print("MOTOR_L_PINS:ENA=D"); port.print(ENA);
  port.print(",IN1=D"); port.print(IN1);
  port.print(",IN2=D"); port.println(IN2);
  port.print("MOTOR_R_PINS:ENB=D"); port.print(ENB);
  port.print(",IN3=D"); port.print(IN3);
  port.print(",IN4=D"); port.println(IN4);
  port.println("HC06_PINS:RX=D13,TX=D12");
  port.println("LED_PIN:D2");
  port.println("LOGIC_VOLTAGE:5V");
  port.println("STATUS_END");
}

void printPinout(Stream &port) {
  port.println("PINOUT_BEGIN");
  port.println("L298N_ENA:D5");
  port.println("L298N_IN1:D8");
  port.println("L298N_IN2:D9");
  port.println("L298N_IN3:D10");
  port.println("L298N_IN4:D11");
  port.println("L298N_ENB:D6");
  port.println("HC06_TX:D13_RX_SW");
  port.println("HC06_RX:D12_TX_SW");
  port.println("HC06_VCC:5V");
  port.println("HC06_GND:GND");
  port.println("LED:D2");
  port.println("MOTORS_VCC:L298N_VCC_6-12V");
  port.println("PINOUT_END");
}

// ============================================================
// CONTROLE DE MOTORES (baixo nível)
// ============================================================
void setMotorLeft(int speed, bool forward) {
  analogWrite(ENA, speed);
  if (forward) {
    digitalWrite(IN1, HIGH);
    digitalWrite(IN2, LOW);
  } else {
    digitalWrite(IN1, LOW);
    digitalWrite(IN2, HIGH);
  }
}

void setMotorRight(int speed, bool forward) {
  analogWrite(ENB, speed);
  if (forward) {
    digitalWrite(IN3, HIGH);
    digitalWrite(IN4, LOW);
  } else {
    digitalWrite(IN3, LOW);
    digitalWrite(IN4, HIGH);
  }
}

void stopLeft() {
  analogWrite(ENA, 0);
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, LOW);
}

void stopRight() {
  analogWrite(ENB, 0);
  digitalWrite(IN3, LOW);
  digitalWrite(IN4, LOW);
}

void stopMotors() {
  stopLeft();
  stopRight();
}

// ============================================================
// ROTINAS DE TESTE
// ============================================================
void testMotorLeft(Stream &port) {
  port.println("TEST_MOTOR_L_BEGIN");

  port.println("MOTOR_L:FORWARD");
  setMotorLeft(TEST_SPEED, true);
  delay(TEST_DURATION);
  stopLeft();
  delay(PAUSE);

  port.println("MOTOR_L:BACKWARD");
  setMotorLeft(TEST_SPEED, false);
  delay(TEST_DURATION);
  stopLeft();
  delay(PAUSE);

  port.println("TEST_MOTOR_L_END");
}

void testMotorRight(Stream &port) {
  port.println("TEST_MOTOR_R_BEGIN");

  port.println("MOTOR_R:FORWARD");
  setMotorRight(TEST_SPEED, true);
  delay(TEST_DURATION);
  stopRight();
  delay(PAUSE);

  port.println("MOTOR_R:BACKWARD");
  setMotorRight(TEST_SPEED, false);
  delay(TEST_DURATION);
  stopRight();
  delay(PAUSE);

  port.println("TEST_MOTOR_R_END");
}

void testBothMotors(Stream &port) {
  port.println("TEST_MOTORS_BEGIN");
  testMotorLeft(port);
  delay(PAUSE);
  testMotorRight(port);
  port.println("TEST_MOTORS_END");
}

void testForward(Stream &port) {
  port.println("TEST_FORWARD_BEGIN");
  setMotorLeft(TEST_SPEED, true);
  setMotorRight(TEST_SPEED, true);
  delay(TEST_DURATION);
  stopMotors();
  port.println("TEST_FORWARD_END");
}

void testBackward(Stream &port) {
  port.println("TEST_BACKWARD_BEGIN");
  setMotorLeft(TEST_SPEED, false);
  setMotorRight(TEST_SPEED, false);
  delay(TEST_DURATION);
  stopMotors();
  port.println("TEST_BACKWARD_END");
}
