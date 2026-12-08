import pino from "pino";
import { env, isProduction } from "../env.js";

export const logger = pino({
  level: env.LOG_LEVEL,
  base: { service: "arenaku-api" },
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "res.headers['set-cookie']",
      "password",
      "token",
      "signature_key",
      "serverKey",
      "phone",
      "toPhone",
      "*.password",
      "*.token",
      "*.signature_key",
      "*.phone",
    ],
    censor: "[redacted]",
  },
  transport: isProduction
    ? undefined
    : {
        target: "pino-pretty",
        options: { colorize: true, translateTime: "HH:MM:ss", ignore: "pid,hostname,service" },
      },
});
