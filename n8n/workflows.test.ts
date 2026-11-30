import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Guards the exported workflows that ship with the repo: they must never leak
// secrets and must keep the reliability settings the README promises.

const WORKFLOWS_DIRECTORY = join(import.meta.dirname, "workflows");
const ERROR_WORKFLOW_FILE = "error-handler.json";
const HTTP_REQUEST_NODE_TYPE = "n8n-nodes-base.httpRequest";
const MINIMUM_HTTP_ATTEMPTS = 3;

const SECRET_PATTERNS: RegExp[] = [
  /sk_(live|test)_[A-Za-z0-9]+/,
  /whsec_[A-Za-z0-9]+/,
  /Bearer\s+[A-Za-z0-9._-]{10,}/,
  /\b[a-f0-9]{32,}\b/i,
  /"password"\s*:\s*"[^"]+"/i,
];

type WorkflowNode = {
  name: string;
  type: string;
  retryOnFail?: boolean;
  maxTries?: number;
  credentials?: Record<string, Record<string, unknown>>;
};

type Workflow = {
  name: string;
  nodes: WorkflowNode[];
  settings?: { errorWorkflow?: string };
};

const workflowFiles = readdirSync(WORKFLOWS_DIRECTORY).filter((file) => file.endsWith(".json"));

describe("exported n8n workflows", () => {
  if (workflowFiles.length === 0) {
    it.todo("export the n8n workflows to n8n/workflows/");
    return;
  }

  describe.each(workflowFiles)("%s", (file) => {
    const rawContent = readFileSync(join(WORKFLOWS_DIRECTORY, file), "utf8");
    const workflow = JSON.parse(rawContent) as Workflow;

    it.each(SECRET_PATTERNS.map((pattern) => [pattern.source, pattern]))(
      "contains no value matching %s",
      (_source, pattern) => {
        expect(rawContent).not.toMatch(pattern);
      },
    );

    it("references credentials by id and name only", () => {
      for (const node of workflow.nodes) {
        for (const credential of Object.values(node.credentials ?? {})) {
          expect(Object.keys(credential).sort()).toEqual(["id", "name"]);
        }
      }
    });

    it.skipIf(file === ERROR_WORKFLOW_FILE)("routes failures to the error workflow", () => {
      expect(workflow.settings?.errorWorkflow).toBeTruthy();
    });

    it("retries every outbound HTTP request", () => {
      const httpNodes = workflow.nodes.filter((node) => node.type === HTTP_REQUEST_NODE_TYPE);
      for (const node of httpNodes) {
        expect(node.retryOnFail, `${node.name} must retry on fail`).toBe(true);
        expect(node.maxTries ?? 0).toBeGreaterThanOrEqual(MINIMUM_HTTP_ATTEMPTS);
      }
    });
  });
});
