import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { LOAN_STATUSES, REMINDER_EVENT_TYPES } from "../convex/lib/constants";
import { SIGNED_IN_AREA_PREFIXES } from "../lib/routes";

// Guards the exported workflows that ship with the repo: they must never leak
// secrets and must keep the reliability settings the README promises.

const WORKFLOWS_DIRECTORY = join(import.meta.dirname, "workflows");
const ERROR_WORKFLOW_FILE = "error-handler.json";
const REMINDERS_WORKFLOW_FILE = "loan-reminders.json";
const NOTIFICATION_WORKFLOW_FILE = "request-notification.json";
const EMAIL_WORKFLOW_FILES = [NOTIFICATION_WORKFLOW_FILE, REMINDERS_WORKFLOW_FILE];
const HTTP_REQUEST_NODE_TYPE = "n8n-nodes-base.httpRequest";
const WEBHOOK_NODE_TYPE = "n8n-nodes-base.webhook";
const CODE_NODE_TYPE = "n8n-nodes-base.code";
const IF_NODE_TYPE = "n8n-nodes-base.if";
const EMAIL_NODE_TYPE = "n8n-nodes-base.emailSend";
const MINIMUM_HTTP_ATTEMPTS = 3;
const MINIMUM_EMAIL_ATTEMPTS = 3;
const RENDER_NODE_NAME = "Render email";
const APP_URL = "https://lendloop.app.test";

// Any literal address in an export is either personal data or a sender that
// belongs in n8n/.env; the regex inside the test-address guard has no "x@y.z".
const EMAIL_ADDRESS_PATTERN = /[\w.+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}/i;

// Reserved for testing by RFC 2606 / RFC 6761: seed users and convex-test
// factories use them, and a real SMTP server would only bounce them.
const TEST_ADDRESSES = [
  "maria@example.test",
  "owner@EXAMPLE.TEST",
  "someone@example.com",
  "someone@mail.example.org",
  "someone@example.net",
  "someone@site.invalid",
  "someone@shop.example",
  "someone@localhost",
];
const REAL_ADDRESSES = [
  "someone@gmail.com",
  "someone@test.com",
  "someone@notexample.com",
  "someone@example.company",
  "someone@testing.io",
];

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
  parameters?: {
    jsCode?: string;
    fromEmail?: string;
    toEmail?: string;
    emailFormat?: string;
    html?: string;
    text?: string;
    conditions?: {
      conditions?: { leftValue?: string; rightValue?: string; operator?: { operation?: string } }[];
    };
  };
  retryOnFail?: boolean;
  maxTries?: number;
  onError?: string;
  credentials?: Record<string, Record<string, unknown>>;
};

type Workflow = {
  name: string;
  nodes: WorkflowNode[];
  connections: Record<string, { main?: { node: string }[][] }>;
  settings?: { errorWorkflow?: string };
};

function readWorkflow(file: string): Workflow {
  return JSON.parse(readFileSync(join(WORKFLOWS_DIRECTORY, file), "utf8")) as Workflow;
}

function findNodesByType(workflow: Workflow, type: string): WorkflowNode[] {
  return workflow.nodes.filter((node) => node.type === type);
}

// Output index 0 is the main (or "true") branch, 1 the error (or "false") one.
function successorsOf(workflow: Workflow, nodeName: string, output: number): string[] {
  return (workflow.connections[nodeName]?.main?.[output] ?? []).map((edge) => edge.node);
}

function predecessorsOf(workflow: Workflow, nodeName: string): { from: string; output: number }[] {
  return Object.entries(workflow.connections).flatMap(([from, { main = [] }]) =>
    main.flatMap((edges, output) =>
      edges.some((edge) => edge.node === nodeName) ? [{ from, output }] : [],
    ),
  );
}

function findNodeByName(workflow: Workflow, name: string): WorkflowNode | undefined {
  return workflow.nodes.find((node) => node.name === name);
}

// Runs a Code node's JavaScript as n8n would, with the n8n globals it reads
// passed in. The nodes are plain JavaScript without require, so a sandboxed
// context is enough and keeps them from touching the test process.
function runCodeNode(node: WorkflowNode | undefined, globals: Record<string, unknown>): unknown {
  const code = node?.parameters?.jsCode;
  if (code === undefined) {
    throw new Error(`${node?.name ?? "Node"} has no code`);
  }
  return runInNewContext(`(function () {\n${code}\n})()`, { ...globals });
}

type EmailContent = {
  to: { name: string; email: string };
  subject: string;
  heading: string;
  paragraphs: string[];
  details: { label: string; value: string }[];
  action: { label: string; path: string };
};

type RenderedEmail = EmailContent & { html: string; text: string };

// Item-mode Code nodes return one item; all-items ones an array of items.
function firstItemJson<T>(result: unknown): T {
  const item = Array.isArray(result) ? result[0] : result;
  return (item as { json: T }).json;
}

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

    // Anything reachable from a webhook must first pass the HMAC check, so an
    // unsigned request can never trigger a notification.
    it("verifies the signature before any other node runs", () => {
      const webhooks = workflow.nodes.filter((node) => node.type === WEBHOOK_NODE_TYPE);
      for (const webhook of webhooks) {
        const successors = (workflow.connections[webhook.name]?.main ?? []).flat();
        expect(successors, `${webhook.name} must lead to exactly one node`).toHaveLength(1);
        const verifier = workflow.nodes.find((node) => node.name === successors[0].node);
        expect(verifier?.type).toBe(CODE_NODE_TYPE);
        expect(verifier?.parameters?.jsCode).toContain("createHmac");
        expect(verifier?.parameters?.jsCode).toContain("timingSafeEqual");
      }
    });

    it("contains no literal email address", () => {
      expect(rawContent).not.toMatch(EMAIL_ADDRESS_PATTERN);
    });

    it("retries every outbound HTTP request", () => {
      const httpNodes = workflow.nodes.filter((node) => node.type === HTTP_REQUEST_NODE_TYPE);
      for (const node of httpNodes) {
        expect(node.retryOnFail, `${node.name} must retry on fail`).toBe(true);
        expect(node.maxTries ?? 0).toBeGreaterThanOrEqual(MINIMUM_HTTP_ATTEMPTS);
      }
    });
  });

  // A reminder type the workflow has no message for would fail on every run.
  it.skipIf(!workflowFiles.includes(REMINDERS_WORKFLOW_FILE)).each(REMINDER_EVENT_TYPES)(
    "writes a reminder message for %s",
    (type) => {
      const workflow = readWorkflow(REMINDERS_WORKFLOW_FILE);
      const code = workflow.nodes.map((node) => node.parameters?.jsCode ?? "").join("\n");
      expect(code).toMatch(new RegExp(`\\b${type}:`));
    },
  );
  describe.each(EMAIL_WORKFLOW_FILES.filter((file) => workflowFiles.includes(file)))(
    "%s email delivery",
    (file) => {
      const workflow = readWorkflow(file);
      const emailNodes = findNodesByType(workflow, EMAIL_NODE_TYPE);

      it("sends through exactly one Send Email node", () => {
        expect(emailNodes).toHaveLength(1);
      });

      it("takes the SMTP server from an n8n credential", () => {
        for (const node of emailNodes) {
          expect(Object.keys(node.credentials ?? {})).toEqual(["smtp"]);
        }
      });

      it("reads the sender from MAIL_FROM and the recipient from the message", () => {
        for (const node of emailNodes) {
          expect(node.parameters?.fromEmail).toBe("={{ $env.MAIL_FROM }}");
          expect(node.parameters?.toEmail).toContain("$json.to.email");
        }
      });

      // The guard is the only way in: no path reaches SMTP without passing it,
      // and only real recipients get a message rendered.
      it("only reaches Send Email through the guard's false branch and Render email", () => {
        for (const node of emailNodes) {
          expect(predecessorsOf(workflow, node.name)).toEqual([
            { from: RENDER_NODE_NAME, output: 0 },
          ]);
          const renderPredecessors = predecessorsOf(workflow, RENDER_NODE_NAME);
          expect(renderPredecessors).toHaveLength(1);
          expect(findNodeByName(workflow, renderPredecessors[0].from)?.type).toBe(IF_NODE_TYPE);
          expect(renderPredecessors[0].output).toBe(1);
        }
      });

      it("sends the rendered HTML with a plain-text alternative", () => {
        for (const node of emailNodes) {
          expect(node.parameters?.emailFormat).toBe("both");
          expect(node.parameters?.html).toBe("={{ $json.html }}");
          expect(node.parameters?.text).toBe("={{ $json.text }}");
        }
      });

      describe("test-address guard", () => {
        const guard = workflow.nodes.find(
          (node) =>
            node.type === IF_NODE_TYPE &&
            successorsOf(workflow, node.name, 1).includes(RENDER_NODE_NAME),
        );
        const condition = guard?.parameters?.conditions?.conditions?.[0];

        it("matches the lowercased recipient against a regex", () => {
          expect(condition?.operator?.operation).toBe("regex");
          expect(condition?.leftValue).toContain("$json.to.email");
          expect(condition?.leftValue).toContain("toLowerCase()");
        });

        // Mirrors the node: the left value is lowercased before matching.
        const isTestAddress = (address: string): boolean =>
          new RegExp(condition?.rightValue ?? "(?!)").test(address.toLowerCase());

        it.each(TEST_ADDRESSES)("skips SMTP for %s", (address) => {
          expect(isTestAddress(address)).toBe(true);
        });

        it.each(REAL_ADDRESSES)("sends to %s", (address) => {
          expect(isTestAddress(address)).toBe(false);
        });

        it("logs skipped messages without the recipient's contact", () => {
          const skipNodes = successorsOf(workflow, guard?.name ?? "", 0).map((name) =>
            workflow.nodes.find((node) => node.name === name),
          );
          expect(skipNodes).toHaveLength(1);
          expect(skipNodes[0]?.type).toBe(CODE_NODE_TYPE);
          expect(skipNodes[0]?.parameters?.jsCode).toContain("console.log");
          expect(skipNodes[0]?.parameters?.jsCode).not.toMatch(/\.email\b|\bto\.|\.name\b/);
        });
      });
    },
  );

  describe.skipIf(!workflowFiles.includes(NOTIFICATION_WORKFLOW_FILE))(
    "request notification email failures",
    () => {
      const [emailNode] = findNodesByType(
        readWorkflow(NOTIFICATION_WORKFLOW_FILE),
        EMAIL_NODE_TYPE,
      );

      // One message per execution, so a node-level retry resends only that one.
      it("retries the email before giving up", () => {
        expect(emailNode?.retryOnFail).toBe(true);
        expect(emailNode?.maxTries ?? 0).toBeGreaterThanOrEqual(MINIMUM_EMAIL_ATTEMPTS);
      });

      // The execution must fail, so the webhook answers 5xx and Convex retries
      // and finally records the notification as failed.
      it("lets a failed email fail the webhook call", () => {
        expect(emailNode?.onError).toBeUndefined();
      });
    },
  );

  describe.skipIf(!workflowFiles.includes(REMINDERS_WORKFLOW_FILE))(
    "reminder email failures",
    () => {
      const workflow = readWorkflow(REMINDERS_WORKFLOW_FILE);
      const [emailNode] = findNodesByType(workflow, EMAIL_NODE_TYPE);

      // n8n retries a node by running it again for every item, which would
      // email the borrowers already reached twice. A failed reminder is
      // written back instead, and Convex hands it out again on the next run.
      it("does not retry the batch at node level", () => {
        expect(emailNode?.retryOnFail ?? false).toBe(false);
      });

      // One bad address must not stop the batch.
      it("routes a failed email to the failed write-back", () => {
        expect(emailNode?.onError).toBe("continueErrorOutput");
        expect(successorsOf(workflow, emailNode?.name ?? "", 1)).toEqual(["Mark as failed"]);
      });
    },
  );
  describe.skipIf(!EMAIL_WORKFLOW_FILES.every((file) => workflowFiles.includes(file)))(
    "email content and layout",
    () => {
      const notificationWorkflow = readWorkflow(NOTIFICATION_WORKFLOW_FILE);
      const remindersWorkflow = readWorkflow(REMINDERS_WORKFLOW_FILE);
      const renderNode = findNodeByName(notificationWorkflow, RENDER_NODE_NAME);

      const buildNotification = (status: string, overrides: Record<string, unknown> = {}) => {
        const notification = {
          loanId: "loan123",
          idempotencyKey: `request_notification:loan123:${status}`,
          status,
          toolName: "Cordless drill",
          startDate: "2026-12-10",
          endDate: "2026-12-12",
          recipient: { role: "borrower", name: "Ana", email: "ana@mail.test" },
          ...overrides,
        };
        return firstItemJson<EmailContent>(
          runCodeNode(findNodeByName(notificationWorkflow, "Build message"), {
            $input: { first: () => ({ json: { notification } }) },
          }),
        );
      };

      const buildReminder = (type: string) =>
        firstItemJson<EmailContent>(
          runCodeNode(findNodeByName(remindersWorkflow, "Build reminder"), {
            $json: {
              type,
              loanId: "loan123",
              idempotencyKey: `${type}:loan123:2026-12-14`,
              toolName: "Cordless drill",
              startDate: "2026-12-10",
              endDate: "2026-12-12",
              daysPastDue: 2,
              borrower: { name: "Ana", email: "ana@mail.test" },
            },
          }),
        );

      const render = (content: EmailContent, appUrl: string = APP_URL) =>
        firstItemJson<RenderedEmail>(
          runCodeNode(renderNode, { $json: content, $env: { APP_URL: appUrl } }),
        );

      // One layout: a fix to the template cannot land in one workflow only.
      it("uses the same Render email code in both workflows", () => {
        expect(renderNode?.parameters?.jsCode).toBeTruthy();
        expect(findNodeByName(remindersWorkflow, RENDER_NODE_NAME)?.parameters?.jsCode).toBe(
          renderNode?.parameters?.jsCode,
        );
      });

      it.each(LOAN_STATUSES)("writes a notification for %s that links into the app", (status) => {
        const content = buildNotification(status);

        expect(content.heading).toBeTruthy();
        expect(content.paragraphs.length).toBeGreaterThan(0);
        expect(SIGNED_IN_AREA_PREFIXES).toContain(content.action.path);
      });

      it.each(REMINDER_EVENT_TYPES)("writes a reminder for %s that links into the app", (type) => {
        const content = buildReminder(type);

        expect(content.heading).toBeTruthy();
        expect(content.to.email).toBe("ana@mail.test");
        expect(SIGNED_IN_AREA_PREFIXES).toContain(content.action.path);
      });

      it("lays out the greeting, heading, details, button and no-reply footer", () => {
        const email = render(buildNotification("approved"));

        expect(email.html).toMatch(/^<!DOCTYPE html>/);
        expect(email.html).toContain(email.heading);
        expect(email.html).toContain("Hi Ana,");
        expect(email.html).toContain("Cordless drill");
        expect(email.html).toContain(`href="${APP_URL}/requests"`);
        expect(email.html).toMatch(/do not reply/i);
      });

      it("writes a plain-text alternative with the full link", () => {
        const email = render(buildNotification("requested"));

        expect(email.text).not.toMatch(/<[a-z!/]/i);
        expect(email.text).toContain("Hi Ana,");
        expect(email.text).toContain(`${APP_URL}/incoming`);
        expect(email.text).toMatch(/do not reply/i);
      });

      // Tool and user names are typed by members: unescaped, a listing named
      // with markup would put a forged link in someone else's inbox.
      it("escapes member-provided text in the HTML", () => {
        const email = render(
          buildNotification("approved", {
            toolName: '<a href="https://evil.test">Drill</a>',
            recipient: { role: "borrower", name: 'Ana & "Bia" <b>', email: "ana@mail.test" },
          }),
        );

        expect(email.html).not.toContain('<a href="https://evil.test">');
        expect(email.html).not.toContain("<b>");
        expect(email.html).toContain("&lt;a href=&quot;https://evil.test&quot;&gt;Drill&lt;/a&gt;");
        expect(email.html).toContain("Ana &amp; &quot;Bia&quot; &lt;b&gt;");
      });

      it("drops a trailing slash from APP_URL", () => {
        const email = render(buildNotification("approved"), `${APP_URL}/`);

        expect(email.html).toContain(`href="${APP_URL}/requests"`);
      });

      it.each(["https://evil.test", "//evil.test", "/admin", "javascript:alert(1)"])(
        "refuses to link to %s",
        (path) => {
          const content = { ...buildNotification("approved"), action: { label: "Open", path } };

          expect(() => render(content)).toThrow();
        },
      );

      it.each(["", "ftp://lendloop.test", "not a url"])(
        "refuses to render without a valid APP_URL (%j)",
        (appUrl) => {
          expect(() => render(buildNotification("approved"), appUrl)).toThrow();
        },
      );
    },
  );
});
