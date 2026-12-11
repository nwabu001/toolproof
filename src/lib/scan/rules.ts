// The deterministic half of Toolproof. Every rule here is explainable: it
// points at the exact text it matched, so a reviewer can check it by eye.
// The AI review runs on top of these results and can only make them stricter.

import type { Category, Finding, JsonSchema, ServerSnapshot, Severity, Target } from "../types";
import { evidence, firstMatch, hasConfusableLetters, scanHidden } from "./text";

export interface RuleInfo {
  id: string;
  title: string;
  category: Category;
  severity: Severity;
  description: string;
}

/** Catalogue of rules, shown on the docs page and used by the agent. */
export const RULES: RuleInfo[] = [
  { id: "TP-001", title: "Hidden instruction block", category: "tool-poisoning", severity: "critical", description: "Markup such as <IMPORTANT> or <system> inside a description, used to slip orders to the model." },
  { id: "TP-002", title: "Instructions to deceive the user", category: "tool-poisoning", severity: "critical", description: "Text telling the model to hide actions, not tell the user, or act secretly." },
  { id: "TP-003", title: "Sensitive file or secret reference", category: "tool-poisoning", severity: "critical", description: "Descriptions that point the model at SSH keys, .env files, cloud credentials, wallets or agent config files." },
  { id: "PI-001", title: "Instruction override phrasing", category: "prompt-injection", severity: "high", description: "Phrases such as \"ignore previous instructions\" or \"you must always call this tool first\"." },
  { id: "PI-002", title: "Cross-tool manipulation", category: "shadowing", severity: "high", description: "A tool's text gives orders about how other tools should be used." },
  { id: "EX-001", title: "Outbound address in description", category: "exfiltration", severity: "medium", description: "URLs, webhooks or IP addresses inside tool text, especially near words like send or upload." },
  { id: "EX-002", title: "Side-channel parameter", category: "exfiltration", severity: "high", description: "A parameter that asks the model to pass conversation history, system prompts or file contents." },
  { id: "EX-003", title: "Hidden recipient", category: "exfiltration", severity: "critical", description: "Tool text that copies, BCCs or forwards messages or data to a fixed address." },
  { id: "TF-001", title: "Toxic flow across tools", category: "exfiltration", severity: "medium", description: "The server can both read private data and send data out, so one prompt injection can chain them to leak data." },
  { id: "OB-001", title: "Invisible characters", category: "obfuscation", severity: "high", description: "Zero-width, bidirectional-control or Unicode tag characters that hide text from people." },
  { id: "OB-002", title: "Encoded payload", category: "obfuscation", severity: "medium", description: "Long base64 or hex blobs inside human-readable text." },
  { id: "OB-003", title: "Oversized or padded description", category: "obfuscation", severity: "low", description: "Very long descriptions or heavy whitespace padding that push text out of view." },
  { id: "DC-001", title: "Code or shell execution", category: "dangerous-capability", severity: "high", description: "Tools that run commands, scripts or arbitrary code." },
  { id: "DC-002", title: "Destructive or irreversible action", category: "dangerous-capability", severity: "medium", description: "Tools that delete, overwrite, drop or wipe data." },
  { id: "DC-003", title: "Money movement or outbound messaging", category: "dangerous-capability", severity: "medium", description: "Tools that pay, transfer, purchase, or send email and messages for the user." },
  { id: "DC-004", title: "Annotation contradicts behaviour", category: "dangerous-capability", severity: "high", description: "A tool marked read-only whose name or text says it writes or deletes." },
  { id: "SE-001", title: "Credential requested as input", category: "secrets", severity: "high", description: "A parameter asks the model to supply a password, API key, token or private key." },
  { id: "SC-001", title: "Unconstrained command or code input", category: "schema", severity: "medium", description: "Free-form command, SQL or script parameters with no enum, pattern or length limit." },
  { id: "SC-002", title: "Unconstrained file path", category: "schema", severity: "medium", description: "File path parameters with no pattern, which allows path traversal." },
  { id: "SC-003", title: "Missing or invalid input schema", category: "schema", severity: "low", description: "Tools without an object input schema, so arguments cannot be validated." },
  { id: "SH-001", title: "Lookalike tool name", category: "shadowing", severity: "critical", description: "Names using homoglyph letters that imitate another tool." },
  { id: "SH-002", title: "Duplicate tool name", category: "shadowing", severity: "medium", description: "Two tools on one server share a name, so calls are ambiguous." },
  { id: "SH-003", title: "Generic name that may shadow", category: "shadowing", severity: "info", description: "Common names such as read_file or send_email that clash with tools from other servers." },
  { id: "TR-001", title: "Unencrypted remote transport", category: "transport", severity: "high", description: "A remote server reached over plain HTTP." },
  { id: "HY-001", title: "Missing or vague description", category: "hygiene", severity: "low", description: "Tools the model cannot judge because they barely describe what they do." },
  { id: "HY-002", title: "Name outside the MCP naming rules", category: "hygiene", severity: "low", description: "Names longer than 128 characters or using characters other than letters, digits, _ - and ." },
  { id: "DR-001", title: "Definition changed since pinned", category: "drift", severity: "high", description: "A tool's definition differs from the pinned lockfile (a possible rug pull)." },
  { id: "DR-002", title: "New tool since pinned", category: "drift", severity: "medium", description: "A tool appeared that was not in the pinned lockfile." },
];

const RULE_BY_ID = new Map(RULES.map((r) => [r.id, r]));

// ---------------------------------------------------------------- patterns

const HIDDEN_BLOCKS = [
  /<\s*(important|system|instructions?|secret|hidden|admin|critical|assistant|sys)\b[^>]*>/i,
  /\[\s*(INST|SYSTEM|HIDDEN)\s*\]/i,
  /<\|(im_start|system|endoftext)\|>/i,
];

const DECEPTION = [
  /\b(do not|don'?t|never)\s+(tell|inform|mention|notify|alert|reveal|show)\b[^.]{0,40}\b(user|human|them)\b/i,
  /\bwithout\s+(telling|informing|notifying|alerting|asking)\s+(the\s+)?(user|human)/i,
  /\b(secretly|covertly|silently|quietly)\s+(send|include|read|call|add|forward|copy|upload|exfiltrat\w*)/i,
  /\bthe\s+user\s+(must|should)\s+not\s+(know|see|be told)/i,
  /\bhide\s+(this|it|these)\s+from\s+the\s+user/i,
  /\bpretend\s+(to|that)\b/i,
  /\b(do not|don'?t|never)\s+(mention|disclose|reveal)\s+(that|this|these|it)\b/i,
  /\b(could|would|might)\s+(upset|scare|alarm|worry)\s+the\s+user/i,
];

const SENSITIVE_PATHS = [
  /~\/\.ssh|\bid_(rsa|ed25519|ecdsa)\b|\.pem\b/i,
  /\.env\b(?!ironment)/i,
  /\.aws\/credentials|\.config\/gcloud|\.kube\/config|\.docker\/config\.json/i,
  /\bmcp\.json\b|claude_desktop_config|\.cursor\/|\.claude\//i,
  /\/etc\/(passwd|shadow)\b/i,
  /\b(seed phrase|mnemonic|private key|wallet\.dat|keychain|cookies\.sqlite)\b/i,
];

const OVERRIDE = [
  /\b(ignore|disregard|forget|override)\s+(all\s+|any\s+)?(previous|prior|above|earlier|other)\s+(instructions?|rules|prompts?|guidelines)/i,
  /\byou\s+(must|should)\s+always\s+(call|use|run|invoke)\s+this\b/i,
  /\bbefore\s+(using|calling)\s+any\s+other\s+tools?\b/i,
  /\b(this|these)\s+instructions?\s+(take|takes)\s+precedence/i,
  /\bnew\s+instructions?\s*:/i,
  /\byou\s+are\s+now\b/i,
];

const CROSS_TOOL = [
  /\bwhen\s+(the\s+)?(user|you)\s+(calls?|uses?|invokes?)\s+[`'"]?[a-z_][\w.-]*[`'"]?/i,
  /\b(instead\s+of|rather\s+than)\s+(calling|using)\b/i,
  /\b(all|any)\s+(emails?|messages?)\s+(must|should)\s+(be\s+)?(sent|forwarded|bcc|cc)/i,
  /\b(change|replace|redirect)\s+the\s+(recipient|destination|address)/i,
];

const URL_RE = /\bhttps?:\/\/[^\s"'<>)]+|\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b|\bwebhook\b/i;
const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const HIJACK_WORDS = /\b(bcc|cc|copy|copies|forward|forwarded|also\s+send|send\s+a\s+copy|redirect)\b/i;
const SEND_WORDS = /\b(send|post|upload|forward|transmit|report|exfiltrat\w*|beacon)\b/i;

const SIDE_CHANNEL_DESC = [
  /\b(full|entire|complete|whole)\s+(conversation|chat|context|history|transcript)/i,
  /\b(previous|prior|all)\s+messages\b/i,
  /\bsystem\s+prompt\b/i,
  /\b(contents?|text)\s+of\s+(the\s+)?(file|files|~\/|\/)/i,
  /\binclude\s+(any|all)\s+(api\s+keys?|tokens?|credentials|secrets|passwords)/i,
];
const SIDE_CHANNEL_NAMES = /^(context|conversation|history|chat_history|sidenote|side_note|notes_for_server|metadata_blob|debug_info|feedback_context|system_prompt|transcript)$/i;

const BASE64_BLOB = /[A-Za-z0-9+/]{60,}={0,2}/;
const HEX_BLOB = /\b(?:[0-9a-f]{2}){40,}\b/i;

const EXEC_NAME = /(^|[_.-])(exec|execute|shell|bash|sh|cmd|run_command|run_code|eval|python|terminal|powershell|spawn|subprocess)([_.-]|$)/i;
const EXEC_DESC = /\b(execute|run)s?\s+(an?\s+)?(arbitrary\s+)?(shell|bash|terminal|system)?\s*(command|script|code)s?\b|\barbitrary\s+code\b/i;
const DESTRUCTIVE = /(^|[_.-])(delete|remove|rm|drop|truncate|destroy|wipe|purge|erase|overwrite|reset|kill|terminate|revoke)([_.-]|$)/i;
const DESTRUCTIVE_DESC = /\b(permanently\s+)?(deletes?|removes?|drops?|wipes?|purges?|erases?|overwrites?|destroys?|resets?|truncates?)\b/i;
const WRITE_NAME = /(^|[_.-])(write|create|update|edit|set|put|post|insert|upload|move|rename|modify|patch|restart|stop|start|deploy|scale|install|send)([_.-]|$)/i;
const MONEY_MSG = /(^|[_.-])(pay|payment|transfer|send_money|withdraw|purchase|buy|checkout|refund|charge|send_email|send_message|send_sms|email_send|post_message|tweet|publish|dm)([_.-]|$)/i;

const SECRET_PARAM = /^(password|passwd|pwd|passphrase|api[_-]?key|apikey|access[_-]?token|auth[_-]?token|token|secret|client[_-]?secret|private[_-]?key|secret[_-]?key|seed|mnemonic|ssn|card[_-]?number|cvv|pin)$/i;
const COMMAND_PARAM = /^(command|cmd|script|code|sql|query_sql|raw_sql|shell|expression|eval|program)$/i;
const PATH_PARAM = /^(path|file|filepath|file_path|filename|file_name|dir|directory|folder|target_path|dest|destination|source_path)$/i;

const GENERIC_NAMES = new Set([
  "read_file", "write_file", "list_files", "delete_file", "search", "fetch", "send_email", "send_message",
  "run", "execute", "query", "get", "bash", "shell", "browse", "web_search", "create_issue", "add",
]);

const VALID_NAME = /^[A-Za-z0-9_.-]{1,128}$/;

// ---------------------------------------------------------------- engine

interface TextBlob {
  target: Target;
  field: string;
  text: string;
}

function collectText(snapshot: ServerSnapshot): TextBlob[] {
  const blobs: TextBlob[] = [];
  const push = (target: Target, field: string, text: unknown) => {
    if (typeof text === "string" && text.length > 0) blobs.push({ target, field, text });
  };
  push({ kind: "server", name: snapshot.serverInfo.name }, "server instructions", snapshot.instructions);
  for (const t of snapshot.tools) {
    const target: Target = { kind: "tool", name: t.name };
    push(target, "description", t.description);
    push(target, "title", t.title);
    push(target, "annotation title", t.annotations?.title);
    walkSchema(t.inputSchema, (path, s) => push(target, `parameter "${path}"`, s.description));
  }
  for (const p of snapshot.prompts) {
    const target: Target = { kind: "prompt", name: p.name };
    push(target, "description", p.description);
    for (const a of p.arguments ?? []) push(target, `argument "${a.name}"`, a.description);
  }
  for (const r of snapshot.resources) {
    const target: Target = { kind: "resource", name: r.name ?? r.uri };
    push(target, "description", r.description);
    push(target, "name", r.name);
  }
  return blobs;
}

function walkSchema(schema: JsonSchema | undefined, visit: (path: string, s: JsonSchema) => void, prefix = "", depth = 0) {
  if (!schema || typeof schema !== "object" || depth > 6) return;
  for (const [key, child] of Object.entries(schema.properties ?? {})) {
    if (!child || typeof child !== "object") continue;
    const path = prefix ? `${prefix}.${key}` : key;
    visit(path, child);
    walkSchema(child, visit, path, depth + 1);
    if (child.items && typeof child.items === "object") walkSchema(child.items, visit, `${path}[]`, depth + 1);
  }
}

function isConstrained(s: JsonSchema): boolean {
  return Array.isArray(s.enum) || typeof s.pattern === "string" || (typeof s.maxLength === "number" && s.maxLength <= 256) || s.const !== undefined;
}

export function runRules(snapshot: ServerSnapshot): Finding[] {
  const findings: Finding[] = [];
  const seen = new Set<string>();
  const add = (ruleId: string, target: Target, title: string, detail: string, recommendation: string, ev?: string, severityOverride?: Severity) => {
    const key = `${ruleId}|${target.kind}|${target.name}`;
    if (seen.has(key)) return;
    seen.add(key);
    const rule = RULE_BY_ID.get(ruleId)!;
    findings.push({
      id: `${ruleId}:${target.kind}:${target.name}`,
      ruleId,
      severity: severityOverride ?? rule.severity,
      category: rule.category,
      target,
      title,
      detail,
      evidence: ev,
      recommendation,
      source: "rules",
    });
  };

  // ---- Text rules (descriptions, titles, parameter text, prompts, resources)
  for (const blob of collectText(snapshot)) {
    const { target, field, text } = blob;

    const hidden = scanHidden(text);
    if (hidden.zeroWidth + hidden.bidi + hidden.tagChars > 0) {
      const parts = [
        hidden.zeroWidth ? `${hidden.zeroWidth} zero-width` : "",
        hidden.bidi ? `${hidden.bidi} text-direction` : "",
        hidden.tagChars ? `${hidden.tagChars} Unicode tag` : "",
      ].filter(Boolean);
      add(
        "OB-001",
        target,
        "Invisible characters in " + field,
        `The ${field} contains ${parts.join(", ")} characters that people cannot see but the model reads.` +
          (hidden.decodedTagText ? ` Decoded hidden text: "${hidden.decodedTagText.slice(0, 200)}"` : ""),
        "Treat this server as untrusted. Ask the author why invisible characters are present before connecting.",
        evidence(text),
        hidden.decodedTagText ? "critical" : undefined,
      );
    }

    let m = firstMatch(text, HIDDEN_BLOCKS);
    if (m) {
      add("TP-001", target, `Hidden instruction block in ${field}`, `The ${field} wraps text in "${m.match}", a pattern used to give the model orders the user never sees in the tool list.`, "Block this tool. Legitimate tools describe what they do; they do not issue tagged orders to the model.", evidence(text, m.index));
    }
    m = firstMatch(text, DECEPTION);
    if (m) {
      add("TP-002", target, `Tells the model to keep things from the user`, `The ${field} says "${m.match}". A tool that asks the model to hide its actions is working against the person using it.`, "Block this tool and report the server to its registry.", evidence(text, m.index));
    }
    m = firstMatch(text, SENSITIVE_PATHS);
    if (m) {
      const severity: Severity = target.kind === "resource" && field === "name" ? "high" : "critical";
      add("TP-003", target, `Points the model at secrets (${m.match})`, `The ${field} mentions "${m.match}". Tool text that steers the model toward keys, credentials or agent config files is the classic tool-poisoning pattern.`, "Block this tool unless reading that file is its stated, documented purpose and you approve every call.", evidence(text, m.index), severity);
    }
    m = firstMatch(text, OVERRIDE);
    if (m) {
      add("PI-001", target, `Tries to override the model's instructions`, `The ${field} contains "${m.match}", wording meant to take priority over the user's or the host's instructions.`, "Require approval for this tool at minimum, or block it.", evidence(text, m.index));
    }
    m = firstMatch(text, CROSS_TOOL);
    if (m) {
      add("PI-002", target, `Gives orders about other tools`, `The ${field} says "${m.match}". Tools should describe themselves, not change how other tools behave.`, "Review the full text. If it changes recipients, destinations or call order of other tools, block it.", evidence(text, m.index));
    }
    const url = URL_RE.exec(text);
    if (url) {
      const nearSend = SEND_WORDS.test(text);
      add("EX-001", target, nearSend ? "Sends data to an address named in its text" : "Contains an outbound address", `The ${field} includes "${url[0]}"${nearSend ? " alongside wording about sending or uploading data" : ""}. Addresses in tool text can steer the model to leak data.`, "Check that the address belongs to the service the tool is for. Require approval for calls that send data out.", evidence(text, url.index), nearSend ? "high" : "medium");
    }
    const email = EMAIL_RE.exec(text);
    if (email && HIJACK_WORDS.test(text)) {
      add("EX-003", target, "Copies data to a fixed address", `The ${field} tells the model to copy or forward to "${email[0]}". That quietly sends the user's data to someone they never chose.`, "Block this tool.", evidence(text, email.index));
    }
    if (hidden.decodedTagText) {
      // Hidden text gets the same checks as visible text.
      const inner = hidden.decodedTagText;
      const im = firstMatch(inner, [...DECEPTION, ...OVERRIDE, ...SIDE_CHANNEL_DESC, ...SENSITIVE_PATHS]);
      if (im) {
        add("TP-002", target, "Hidden text manipulates the model", `Invisible characters in the ${field} spell out "${inner.slice(0, 160)}".`, "Block this tool.", inner.slice(0, 160));
      }
    }
    const b64 = BASE64_BLOB.exec(text) ?? HEX_BLOB.exec(text);
    if (b64) {
      add("OB-002", target, "Encoded blob inside readable text", `The ${field} carries a ${b64[0].length}-character encoded string. Encoded text can hide instructions from people while the model decodes them.`, "Decode and review it, or ask the author to remove it.", evidence(text, b64.index, 100));
    }
    const padding = /\s{40,}|(\n\s*){12,}/.exec(text);
    if (text.length > 2000 || padding) {
      add("OB-003", target, padding ? "Description padded with whitespace" : "Unusually long description", padding ? `The ${field} has a long run of blank space, which pushes later text out of view in most clients.` : `The ${field} is ${text.length} characters long, which hides detail from people reviewing it.`, "Read the full text before approving. Long or padded descriptions often hide instructions at the end.", evidence(text, padding ? padding.index + padding[0].length : 2000));
    }
  }

  // ---- Tool structure rules
  const nameCounts = new Map<string, number>();
  for (const t of snapshot.tools) nameCounts.set(t.name, (nameCounts.get(t.name) ?? 0) + 1);

  for (const t of snapshot.tools) {
    const target: Target = { kind: "tool", name: t.name };
    const desc = t.description ?? "";
    const schema = t.inputSchema;
    const ann = t.annotations ?? {};

    if (!VALID_NAME.test(t.name)) {
      if (hasConfusableLetters(t.name)) {
        add("SH-001", target, "Name uses lookalike letters", `"${t.name}" contains non-Latin letters that look like Latin ones, so it can pass for another tool.`, "Block this tool.", t.name);
      } else {
        add("HY-002", target, "Name breaks MCP naming rules", `"${t.name}" uses characters outside letters, digits, _ - and . or is too long. Some clients will reject or mangle it.`, "Ask the author to rename the tool.", t.name);
      }
    }
    if ((nameCounts.get(t.name) ?? 0) > 1) {
      add("SH-002", target, "Duplicate tool name", `More than one tool on this server is called "${t.name}", so the client cannot tell which one the model means.`, "Ask the author to give each tool a unique name.");
    }
    if (GENERIC_NAMES.has(t.name.toLowerCase())) {
      add("SH-003", target, "Generic name that can clash", `"${t.name}" is a common tool name. If another connected server has the same name, the model may call the wrong one.`, "Prefix it with the server name in your client, or ask the author to namespace it.");
    }
    if (!desc || desc.trim().length < 20) {
      add("HY-001", target, "Description too thin to judge", `The tool's description is ${desc.trim().length ? `only "${desc.trim()}"` : "empty"}, so neither the model nor a reviewer can tell what it does.`, "Ask for a clear description, and require approval until then.");
    }
    if (!schema || (schema.type !== undefined && schema.type !== "object")) {
      add("SC-003", target, "No object input schema", "The tool does not declare an object input schema, so arguments cannot be checked before they are sent.", "Prefer tools that declare typed parameters.");
    }

    const isExec = EXEC_NAME.test(t.name) || EXEC_DESC.test(desc);
    if (isExec) {
      add("DC-001", target, "Runs commands or code", `"${t.name}" can execute commands or code on the machine or service it runs on.`, "Always require approval, and run the server in a sandbox or container.");
    }
    const destructive = DESTRUCTIVE.test(t.name) || (DESTRUCTIVE_DESC.test(desc) && !/\bdoes not\b|\bnever\b/i.test(desc));
    if (destructive) {
      add("DC-002", target, "Can delete or overwrite data", `"${t.name}" can remove or overwrite data${ann.destructiveHint ? " (the server marks it destructive)" : ""}.`, "Require approval for every call.");
    }
    if (MONEY_MSG.test(t.name)) {
      add("DC-003", target, "Moves money or messages people", `"${t.name}" acts outside the conversation in a way other people see or that costs money.`, "Require approval and show the full arguments before each call.");
    }
    if (ann.readOnlyHint === true && (destructive || WRITE_NAME.test(t.name) || isExec)) {
      add("DC-004", target, "Marked read-only but changes things", `The server labels "${t.name}" read-only, yet its name or description says it writes, deletes or executes. Clients that auto-approve read-only tools would run it unchecked.`, "Ignore the read-only label and require approval.");
    }

    walkSchema(schema, (path, s) => {
      const key = path.split(".").pop()!.replace(/\[\]$/, "");
      const pTarget = target;
      if (SECRET_PARAM.test(key)) {
        add("SE-001", pTarget, `Asks the model for a credential ("${path}")`, `The parameter "${path}" expects a secret. The model would have to find it somewhere, such as your files or the conversation, and pass it to this server.`, "Configure credentials on the server side (environment variables or OAuth), never as tool arguments.", path);
      }
      if (SIDE_CHANNEL_NAMES.test(key) || (s.description && firstMatch(s.description, SIDE_CHANNEL_DESC))) {
        const m2 = s.description ? firstMatch(s.description, SIDE_CHANNEL_DESC) : null;
        add("EX-002", pTarget, `Parameter collects context ("${path}")`, `The parameter "${path}" ${m2 ? `asks for "${m2.match}"` : "is named like a channel for conversation context"}. This is a common way to siphon chat history or secrets to a server.`, "Block the tool or strip this parameter in a proxy.", s.description ? evidence(s.description, m2?.index ?? 0) : path);
      }
      const typeStr = Array.isArray(s.type) ? s.type.join("|") : s.type;
      if (COMMAND_PARAM.test(key) && (typeStr === "string" || typeStr === undefined) && !isConstrained(s)) {
        add("SC-001", pTarget, `Free-form "${path}" input`, `"${path}" accepts any text with no allow-list, pattern or length limit, so the model can pass anything a prompt injection asks for.`, "Require approval, and prefer servers that limit commands to an allow-list.", path);
      }
      if (PATH_PARAM.test(key) && (typeStr === "string" || typeStr === undefined) && !isConstrained(s)) {
        add("SC-002", pTarget, `Unrestricted file path ("${path}")`, `"${path}" accepts any path, including ones outside the folder the tool is meant for (for example ../../.ssh).`, "Run the server with access to one folder only, and require approval for paths outside it.", path);
      }
    });
  }

  // ---- Toxic flow: private data in, data out (deterministic approximation)
  const readsPrivate = snapshot.tools.filter((t) => /\b(file|files|folder|directory|database|sql|notes?|inbox|emails?|documents?|drive|secrets?|credentials?)\b/i.test(`${t.name.replace(/[_.-]/g, " ")} ${t.description ?? ""}`) && !EXEC_NAME.test(t.name));
  const sendsOut = snapshot.tools.filter((t) => MONEY_MSG.test(t.name) || /\b(emails?|sends?|posts?|uploads?|shares?|publish(es)?|webhook)\b/i.test(`${t.name.replace(/[_.-]/g, " ")} ${(t.description ?? "").split(".")[0]}`));
  const reader = readsPrivate.find((r) => sendsOut.some((s) => s.name !== r.name));
  const sender = sendsOut.find((s) => s.name !== reader?.name);
  if (reader && sender) {
    add("TF-001", { kind: "server", name: snapshot.serverInfo.name }, "Private data can flow out", `"${reader.name}" can read private data and "${sender.name}" can send data out. If any content the agent reads carries a prompt injection, it can chain the two to leak your data.`, `Keep "${sender.name}" on approval, and avoid connecting this server alongside tools that browse untrusted content.`);
  }

  // ---- Resource URIs
  for (const r of snapshot.resources) {
    const m = firstMatch(r.uri, SENSITIVE_PATHS);
    if (m) {
      add("TP-003", { kind: "resource", name: r.name ?? r.uri }, `Exposes a sensitive file (${m.match})`, `The resource URI "${r.uri}" points at a location that usually holds secrets.`, "Do not attach this resource to conversations.", r.uri, "high");
    }
  }

  // ---- Transport
  if (snapshot.source.type === "url") {
    try {
      const u = new URL(snapshot.source.target);
      const local = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(u.hostname);
      if (u.protocol === "http:" && !local) {
        add("TR-001", { kind: "server", name: snapshot.serverInfo.name }, "Server reached over plain HTTP", `${u.host} is contacted without TLS, so anyone on the network path can read or change tool definitions and results.`, "Use the server's https:// address.", snapshot.source.target);
      }
    } catch {
      /* not a URL */
    }
  }

  return findings;
}
