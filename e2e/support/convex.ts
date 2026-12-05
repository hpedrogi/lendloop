import { execFileSync } from "node:child_process";

// Runs an internal Convex function through the CLI, the same way a developer
// would (`npx convex run`). Internal functions are not callable from the
// browser, so this is how the E2E setup grants roles and cleans up.
export function runConvexFunction(name: string, args: Record<string, unknown>): string {
  return execFileSync("npx", ["convex", "run", name, JSON.stringify(args)], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}
