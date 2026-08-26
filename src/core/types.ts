export type MediaType = "video" | "photo" | "audio" | "document" | "animation";

export interface MediaFormat {
  type: MediaType;
  url: string;
  formatId?: string;
  width?: number;
  height?: number;
  duration?: number;
  size?: number;
  quality?: string;
  headers?: Record<string, string>;
  cookies?: string;
}

export interface MediaItem {
  id?: string;
  formats: MediaFormat[];
  caption?: string;
}

export interface Media {
  url: string;
  extractorId: string;
  title?: string;
  caption?: string;
  author?: string;
  thumbnail?: string;
  items: MediaItem[];
  isNSFW?: boolean;
  raw?: unknown;
}

export type VideoQuality = "best" | "1080p" | "720p" | "480p" | "360p";

export interface ChatSettings {
  chatId: number;
  type: "private" | "group" | "supergroup" | "channel";
  language: string;
  captions: boolean;
  mediaAlbumLimit: number;
  silent: boolean;
  nsfw: boolean;
  deleteLinks: boolean;
  defaultQuality: VideoQuality;
  disabledExtractors: string[];
  updatedAt: number;
}

export interface SessionData {
  settings?: Partial<ChatSettings>;
  lastUrlProcessed?: string;
  ephemeralMessageIds?: number[];
}

export interface ExtractorContext {
  url: string;
  chatSettings: ChatSettings;
  abortSignal?: AbortSignal;
  debug: (msg: string) => void;
  info: (msg: string) => void;
  log: (msg: string) => void;
  warn: (msg: string) => void;
  error: (msg: string) => void;
}

export interface Extractor {
  id: string;
  displayName: string;
  urlPatterns: RegExp[];
  hosts: string[];
  redirect?: boolean;
  hidden?: boolean;
  extract: (url: string, ctx: ExtractorContext) => Promise<Media | null>;
}
