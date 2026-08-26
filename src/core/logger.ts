import { config } from "../config.ts";

export type LogLevel = "debug" | "info" | "warn" | "error" | "silent";

const LOG_LEVELS: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
  silent: 4,
};

export class Logger {
  public isEnabled(level: LogLevel): boolean {
    const currentLevel = config.logLevel;
    const currentPriority = LOG_LEVELS[currentLevel] ?? LOG_LEVELS.info;
    const targetPriority = LOG_LEVELS[level] ?? LOG_LEVELS.info;
    return targetPriority >= currentPriority && currentPriority < LOG_LEVELS.silent;
  }

  private formatMessage(level: string, scope?: string, message?: any): string {
    const time = new Date().toISOString();
    const scopeStr = scope ? `[${scope}] ` : "";
    return `${time} [${level.toUpperCase()}] ${scopeStr}${message}`;
  }

  public debug(message: any, ...args: any[]): void {
    if (this.isEnabled("debug")) {
      console.debug(this.formatMessage("debug", undefined, message), ...args);
    }
  }

  public info(message: any, ...args: any[]): void {
    if (this.isEnabled("info")) {
      console.log(this.formatMessage("info", undefined, message), ...args);
    }
  }

  public warn(message: any, ...args: any[]): void {
    if (this.isEnabled("warn")) {
      console.warn(this.formatMessage("warn", undefined, message), ...args);
    }
  }

  public error(message: any, ...args: any[]): void {
    if (this.isEnabled("error")) {
      console.error(this.formatMessage("error", undefined, message), ...args);
    }
  }

  public createScope(scope: string): ScopedLogger {
    return new ScopedLogger(this, scope);
  }
}

export class ScopedLogger {
  constructor(private parent: Logger, private scope: string) {}

  public isEnabled(level: LogLevel): boolean {
    return this.parent.isEnabled(level);
  }

  public debug(message: any, ...args: any[]): void {
    if (this.parent.isEnabled("debug")) {
      console.debug(this.formatMessage("debug", message), ...args);
    }
  }

  public info(message: any, ...args: any[]): void {
    if (this.parent.isEnabled("info")) {
      console.log(this.formatMessage("info", message), ...args);
    }
  }

  public warn(message: any, ...args: any[]): void {
    if (this.parent.isEnabled("warn")) {
      console.warn(this.formatMessage("warn", message), ...args);
    }
  }

  public error(message: any, ...args: any[]): void {
    if (this.parent.isEnabled("error")) {
      console.error(this.formatMessage("error", message), ...args);
    }
  }

  private formatMessage(level: string, message: any): string {
    const time = new Date().toISOString();
    return `${time} [${level.toUpperCase()}] [${this.scope}] ${message}`;
  }
}

export const logger = new Logger();
