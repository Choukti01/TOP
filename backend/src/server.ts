import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { buildApp } from "./app.js";
import { AuthService } from "./auth/service.js";
import { loadConfig } from "./config/env.js";
import { attachFootball } from "./football/rooms.js";

const envPath = resolve(process.cwd(), ".env");

if (existsSync(envPath)) {
  process.loadEnvFile(envPath);
}

const config = loadConfig();
const auth = new AuthService(config);
const app = buildApp(config, auth);

const server = app.listen(config.port, config.host, () => {
  console.info(`TOP API listening at http://${config.host}:${config.port}`);
});

attachFootball(server, auth, new Set([
  config.webOrigin,
  "https://t0p.world", "https://www.t0p.world",
  ...(config.environment === "production" ? [] : ["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:5188", "http://127.0.0.1:5188", "http://localhost:5190", "http://127.0.0.1:5190"])
]));

server.on("error", (error) => {
  console.error("TOP API failed to start", error);
  process.exitCode = 1;
});

process.on("unhandledRejection", (reason) => {
  console.error("TOP API unhandled rejection", { name: reason instanceof Error ? reason.name : "UnknownError", message: reason instanceof Error ? reason.message : String(reason) });
});

process.on("uncaughtException", (error) => {
  console.error("TOP API uncaught exception", { name: error.name, message: error.message });
  process.exitCode = 1;
});
