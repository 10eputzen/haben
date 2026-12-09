import { defineConfig, devices } from "@playwright/test";
import { fileURLToPath } from "node:url";

const basis = process.env.E2E_DATABASE_URL;
if (!basis) throw new Error("E2E_DATABASE_URL für den isolierten PostgreSQL-Testserver fehlt.");
const datenbank = new URL(basis);
if (!datenbank.pathname.endsWith("e2e")) throw new Error("Die E2E-Datenbank muss auf e2e enden; sie wird geleert.");
const port = Number(process.env.E2E_PORT ?? 5100);
const serverURL = `http://localhost:${port}`;
const worker = fileURLToPath(new URL("../../packages/elster/test-fixtures/worker-answer.mjs", import.meta.url));

export default defineConfig({
  testDir: "e2e",
  testMatch: "ustva-wartend-send.spec.ts",
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  use: {
    ...devices["Desktop Chrome"],
    baseURL: serverURL,
    locale: "de-DE",
    timezoneId: "Europe/Berlin",
    deviceScaleFactor: 2,
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {},
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "bun e2e/reset-db.ts && bun run db:migrate && bun e2e/start-server.ts",
    url: `${serverURL}/login`,
    timeout: 180_000,
    reuseExistingServer: false,
    env: {
      ...(process.env as Record<string, string>),
      DATABASE_URL: datenbank.toString(),
      MIGRATION_DATABASE_URL: "",
      E2E_APP_DATABASE_URL: "",
      PORT: String(port),
      BETTER_AUTH_URL: serverURL,
      BETTER_AUTH_SECRET: "e2e-geheimnis-mindestens-zweiunddreissig-zeichen",
      HABEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
      HABEN_SETUP_CODE: "e2e-einrichtungscode",
      HABEN_SCHEDULER: "off",
      HABEN_UPDATE_CHECK: "off",
      HABEN_EVATR: "off",
      DOCUMENTS_DIR: "test-results/ustva-wartend-belege",
      ERIC_DIR: "test-results/ustva-wartend-eric",
      ERIC_HOME: "/nicht-vorhandenes-eric-e2e",
      ERIC_WORKER_PATH: worker,
      ERIC_WORKER_COMMAND: "",
      ELSTER_HERSTELLER_ID: "12345",
      EXTRACTION_BASE_URL: "",
      ANTHROPIC_API_KEY: "",
      HABEN_EINVOICE_DIR: fileURLToPath(new URL("../../packages/dokumente", import.meta.url)),
      E2E_SERVER_COMMAND: "bun .output/server/index.mjs",
    },
  },
});
