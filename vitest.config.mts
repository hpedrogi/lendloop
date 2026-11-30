import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": fileURLToPath(new URL(".", import.meta.url)) },
  },
  test: {
    coverage: {
      provider: "v8",
      include: ["convex/**/*.ts", "components/**/*.tsx", "lib/**/*.ts"],
      exclude: ["convex/_generated/**", "convex/test.factories.ts", "**/*.test.*"],
    },
    projects: [
      {
        extends: true,
        test: {
          name: "convex",
          include: ["convex/**/*.test.ts"],
          environment: "edge-runtime",
          server: { deps: { inline: ["convex-test"] } },
        },
      },
      {
        extends: true,
        test: {
          name: "ui",
          include: ["components/**/*.test.tsx", "lib/**/*.test.ts"],
          environment: "jsdom",
          setupFiles: ["./vitest.setup.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "workflows",
          include: ["n8n/**/*.test.ts"],
          environment: "node",
        },
      },
    ],
  },
});
