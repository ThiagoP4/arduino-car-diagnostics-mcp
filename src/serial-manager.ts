import { SerialPort } from "serialport";
import { ReadlineParser } from "@serialport/parser-readline";

interface PortInfo {
  path: string;
  manufacturer?: string;
  serialNumber?: string;
  pnpId?: string;
  locationId?: string;
  productId?: string;
  vendorId?: string;
}

class SerialManager {
  private port: SerialPort | null = null;
  private parser: ReadlineParser | null = null;
  private buffer: string[] = [];

  async listPorts(): Promise<string[]> {
    const ports: PortInfo[] = await SerialPort.list();
    if (ports.length === 0) return [];

    return ports.map((p) => {
      const parts = [p.path];
      if (p.manufacturer) parts.push(p.manufacturer);
      if (p.productId) parts.push(`PID:${p.productId}`);
      if (p.vendorId) parts.push(`VID:${p.vendorId}`);
      return parts.join(" | ");
    });
  }

  async connect(path: string, baudRate: number = 9600): Promise<void> {
    if (this.port?.isOpen) {
      await this.disconnect();
    }

    return new Promise((resolve, reject) => {
      this.port = new SerialPort({ path, baudRate }, (err) => {
        if (err) {
          reject(new Error(`Failed to open port ${path}: ${err.message}`));
          return;
        }
        resolve();
      });

      this.parser = this.port.pipe(new ReadlineParser({ delimiter: "\n" }));

      this.parser.on("data", (data: string) => {
        const line = data.trim();
        if (line) {
          this.buffer.push(line);
          // Mantém no máximo 200 linhas no buffer
          if (this.buffer.length > 200) {
            this.buffer.shift();
          }
        }
      });

      this.port.on("error", (err) => {
        process.stderr.write(`Serial port error: ${err.message}\n`);
      });
    });
  }

  async disconnect(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.port?.isOpen) {
        this.port = null;
        this.parser = null;
        this.buffer = [];
        resolve();
        return;
      }

      this.port.close((err) => {
        this.port = null;
        this.parser = null;
        this.buffer = [];

        if (err) reject(new Error(`Failed to close port: ${err.message}`));
        else resolve();
      });
    });
  }

  isConnected(): boolean {
    return this.port?.isOpen ?? false;
  }

  getPort(): string {
    return (this.port as unknown as { path: string } | null)?.path ?? "";
  }

  clearBuffer(): void {
    this.buffer = [];
  }

  async send(command: string): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.port?.isOpen) {
        reject(new Error("Not connected to Arduino"));
        return;
      }

      this.port.write(command + "\n", (err) => {
        if (err) reject(new Error(`Failed to send command: ${err.message}`));
        else resolve();
      });
    });
  }

  async readLines(timeoutMs: number = 2000): Promise<string[]> {
    await new Promise((resolve) => setTimeout(resolve, timeoutMs));
    const lines = [...this.buffer];
    this.buffer = [];
    return lines;
  }

  async sendAndRead(
    command: string,
    timeoutMs: number = 3000
  ): Promise<string[]> {
    this.clearBuffer();
    await this.send(command);
    return this.readLines(timeoutMs);
  }
}

// Instância singleton - uma única conexão por vez
export const serialManager = new SerialManager();
