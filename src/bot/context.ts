import { Context, SessionFlavor } from "grammy";
import { ChatSettings, SessionData } from "../core/types.js";

export interface EphemStatusController {
  update: (text: string) => Promise<void>;
  done: () => Promise<void>;
  error: (errorMessage?: string) => Promise<void>;
  messageId?: number;
}

export interface EphemManager {
  reply: (
    text: string,
    other?: Parameters<Context["reply"]>[1],
    ttlMs?: number
  ) => Promise<Awaited<ReturnType<Context["reply"]>>>;
  status: (initialText: string) => Promise<EphemStatusController>;
  track: (messageId: number, ttlMs?: number) => void;
  clean: () => Promise<void>;
}

export interface EphemFlavor {
  ephem: EphemManager;
}

export interface ChatSettingsFlavor {
  chatSettings: ChatSettings;
  t: (key: string, params?: Record<string, string | number>) => string;
}

export type MyContext = Context & SessionFlavor<SessionData> & EphemFlavor & ChatSettingsFlavor;
