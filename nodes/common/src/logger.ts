export type LogLevel = "debug" | "info" | "warn" | "error";

const priorities: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export class Logger {
  private readonly name: string;
  private readonly level: LogLevel;

  constructor(
    name: string,
    level: LogLevel = (process.env.LOG_LEVEL as LogLevel) ?? "info",
  ) {
    this.name = name;
    this.level = level;
  }

  debug(message: string, fields: Record<string, unknown> = {}): void {
    this.write("debug", message, fields);
  }

  info(message: string, fields: Record<string, unknown> = {}): void {
    this.write("info", message, fields);
  }

  warn(message: string, fields: Record<string, unknown> = {}): void {
    this.write("warn", message, fields);
  }

  error(message: string, fields: Record<string, unknown> = {}): void {
    this.write("error", message, fields);
  }

  child(suffix: string): Logger {
    return new Logger(`${this.name}:${suffix}`, this.level);
  }

  private write(level: LogLevel, message: string, fields: Record<string, unknown>): void {
    if (priorities[level] < priorities[this.level]) return;
    const record = {
      ts: new Date().toISOString(),
      level,
      name: this.name,
      message,
      ...fields,
    };
    const line = JSON.stringify(record);
    if (level === "error") console.error(line);
    else console.log(line);
  }
}
