import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
export default defineConfig({
  root: fileURLToPath(new URL("../../../", import.meta.url)),
  test: {
    environment: "node",
    include: ["shared/blockc/**/*.test.ts", "client/src/blockc/**/*.test.ts"],
  },
});
