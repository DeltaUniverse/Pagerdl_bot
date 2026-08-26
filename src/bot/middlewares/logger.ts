import { Middleware } from "grammy";
import { MyContext } from "../context.ts";
import { logger } from "../../core/logger.ts";

export const loggerMiddleware: Middleware<MyContext> = async (ctx, next) => {
  const start = Date.now();
  const updateType = Object.keys(ctx.update).filter((k) => k !== "update_id")[0] || "unknown";
  const user = ctx.from ? `@${ctx.from.username || ctx.from.first_name} (${ctx.from.id})` : "anonymous";
  const chat = ctx.chat ? `${ctx.chat.type} (${ctx.chat.id})` : "global";

  try {
    await next();
    const duration = Date.now() - start;
    logger.debug(`[Update] ${updateType} from ${user} in ${chat} - ${duration}ms`);
  } catch (err) {
    const duration = Date.now() - start;
    logger.error(`[Update Error] ${updateType} from ${user} in ${chat} after ${duration}ms:`, err);
    throw err;
  }
};
