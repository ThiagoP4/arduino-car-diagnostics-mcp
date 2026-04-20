# Diário de Solução do Robô Eletrogate 🚗🤖

Este documento registra a jornada de troubleshooting e a solução final para o problema de falha de comunicação entre o aplicativo de celular (via módulo Bluetooth HC-06) e a ponte-H (motores) do Arduino do Kit Robótica Iniciante.

## ⚠️ Os Sintomas Originais
- O módulo Bluetooth conectava no celular (luz do HC-06 ficava fixa).
- O aplicativo enviava comandos, porém **o carrinho não obedecia os botões direcionais** de modo algum e continuava parado.
- Tentativas anteriores haviam inserido filtros anti-ruído pesados no código, sem sucesso prático.

---

## 🕵️‍♂️ Investigação Passo a Passo

### 1. O Problema da Biblioteca `SoftwareSerial`
A tentativa inicial do código utilizava as portas `Pino 12` e `Pino 13` como RX e TX simulados (via biblioteca `SoftwareSerial`) para fugir do ruído do PWM (Pinos 5 e 6).
* **Diagnóstico:** Ao conectar a ferramenta de análise, descobrimos que o Arduino recebia apenas lixo eletrônico ou uma sequência infinita de `0`. 
* Isso indica que: ou os fios estavam invertidos/com mal contato nessas portas, ou a biblioteca `SoftwareSerial` não conseguia acompanhar a interrupção gerada no Arduino em conjunto com as ponte-H L298N.

### 2. O Teste "Espião"
Para descobrir de vez se a antena do módulo estava estragada ou não, carregamos um código minúsculo e isolado que não fazia uso de motores (Teste Espião).
* Testamos na velocidade 9600 BPS nativa e 38400 BPS de fábrica.
* Ao jogar os pinos para o **Hardware Serial Nativo (Portas 0 e 1)**, conseguimos ler, sem engasgos ou ruídos, os números corretos enviados pelo Joystick: `[255]` (Cabeçalho), `[0]` (Botão vazio) e `[124]` (Eixos X e Y no centro exato).

---

## ✅ O Que Foi Feito Para Resolver

1. **Abandono do Software Serial**
   Removemos inteiramente o uso da biblioteca `SoftwareSerial` e a configuração artificial dos pinos 12 e 13. A biblioteca, ao basear-se puramente em "Pin Change Interrupts", perdia precisão sempre que os picos de corrente da L298N sujavam a linha de terra do circuito.

2. **Utilização do Hardware Serial (Pinos Definitivos)**
   Reescrevemos o código do `carrinho_diagnostico.ino` para escutar pacotes unicamente pela porta `Serial` raiz do sistema:
   * **Modulo TX** ligado de forma definitiva à porta `RX (0)` do Arduino.
   * **Modulo RX** ligado de forma definitiva à porta `TX (1)` do Arduino.
   * *(O Hardware Serial do Atmega328 lê um único bit realizando exatas 16 checagens superrápidas - "Oversampling" -, garantindo uma imunidade profunda a ruídos de motorização que destroem bibliotecas simuladas).*

3. **Remoção de Filtros e Correção de Tensão Lógica**
   No código anterior, a "Chuva de Zeros" havia motivado a criação de uma rotina chamada "Dupla Confirmação" e a ativação de um resistor `INPUT_PULLUP`.
   * **O Teto de Voltagem:** Descobrimos que forçar o Arduino a injetar um pull-up de 5V asfixiava a pequena tensão nativa de 3.3V gerada pelo HC-06 Bluetooth, destruindo e modificando a integridade dos binários recebidos.
   * Removemos a trava pull-up e a amarra de software. Com as tensões equilibradas e na porta correta, o código agora responde a manobras da alavanca de forma elástica e instantânea.

4. **Correção do Circuito Físico**
   Havia um LED incorretamente cabeado na protoboard junto ao módulo Bluetooth que dividia e matava a tensão do sinal elétrico do rádio. Nós removemos fisicamente esse LED e também o jumper de sinal (cabo laranja) que estava gerando um cruzamento de interferência "Fantasma" advinda do motor para as portas de leitura, deixando a protoboard isolada de ruídos elétricos.

---

## 📌 Lembrete Imprescindível para o Futuro
Toda vez que você for fazer upload de um código futuro neste carrinho, você deve **obrigatoriamente desplugar os fios dos Pinos 0 e 1** do Arduino. 

*(A porta USB do seu computador divide essas duas portas com o rádio Bluetooth. Se os fios estiverem lá na hora de carregar, o arquivo dá erro de "Compilation" ou bloqueia a barra de subir o código).*
