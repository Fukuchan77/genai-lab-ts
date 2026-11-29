import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { FunctionDeclaration, Node, SourceFile } from "typescript/ast";
import { SyntaxKind } from "typescript/ast";
import {
  isArrayLiteralExpression,
  isBinaryExpression,
  isBindingElement,
  isCallExpression,
  isFunctionDeclaration,
  isIdentifier,
  isNumericLiteral,
  isObjectBindingPattern,
  isPropertyAccessExpression,
  isStringLiteral,
  isTypeOfExpression,
  isVariableDeclaration,
  isVariableStatement,
} from "typescript/ast/is";
import { formatSyntaxKind } from "typescript/ast/utils";
import { API } from "typescript/sync";
import { afterAll, describe, expect, it } from "vitest";
import { expectGateSuccess, resolveTool, runCommand } from "./helpers/sandbox";

/**
 * Static checks of `scripts/extract-task.ts` and the `extract` task (spec 004, 6.2 to 6.9, 7.10). The script
 * is only read, as text or as a syntax tree: it is never imported or run here, because it needs a local Ollama
 * (7.10). Its behavior is measured by hand and recorded in research.md R-1.
 *
 * Threat scope (spec 004, "Prerequisites"): the checks stop an ordinary change from printing an error
 * object, a message, a cause, or the sentence. They do not try to stop a rewrite that is written to evade them.
 */

const REPO_ROOT = resolve(import.meta.dirname, "..", "..");
const SCRIPT_PATH = "scripts/extract-task.ts";
const EXTRACT_COMMAND = "node --conditions=react-server scripts/extract-task.ts";

function readText(path: string): string {
  return readFileSync(join(REPO_ROOT, path), "utf8");
}

/** The source without comments, so that a word in a comment cannot satisfy or break a check. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

/** The text from the first `{` at or after `marker` to its matching `}`, or undefined when there is none. */
function blockAfter(text: string, marker: string): string | undefined {
  const start = text.indexOf(marker);
  if (start < 0) return undefined;
  const open = text.indexOf("{", start);
  if (open < 0) return undefined;
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    if (text[index] === "{") depth += 1;
    if (text[index] === "}") depth -= 1;
    if (depth === 0) return text.slice(open, index + 1);
  }
  return undefined;
}

/** The text from the first `(` after `marker` to its matching `)`, or undefined when there is none. */
function argumentsAfter(text: string, marker: string): string | undefined {
  const start = text.indexOf(marker);
  if (start < 0) return undefined;
  const open = text.indexOf("(", start);
  if (open < 0) return undefined;
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    if (text[index] === "(") depth += 1;
    if (text[index] === ")") depth -= 1;
    if (depth === 0) return text.slice(open, index + 1);
  }
  return undefined;
}

/** `import { a, type b as c } from "m"` as `m` -> [a, b]. Only the named imports of the script are read. */
function namedImports(text: string): Map<string, string[]> {
  const imports = new Map<string, string[]>();
  for (const match of text.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+"([^"]+)"/g)) {
    const names = (match[1] ?? "")
      .split(",")
      .map((item) => item.trim().replace(/^type\s+/, ""))
      .map((item) => item.split(/\s+as\s+/)[0] ?? "")
      .filter((item) => item !== "");
    const module = match[2] ?? "";
    imports.set(module, [...(imports.get(module) ?? []), ...names]);
  }
  return imports;
}

interface MiseTask {
  readonly description: string;
  /** The `run` entries as mise reports them: text commands and `{ task = "x" }` references. */
  readonly run: readonly unknown[];
  /** The text commands of `run`. */
  readonly commands: readonly string[];
  /** The tasks that this one starts: `run` references, `mise run x` in a command, `depends`, `depends_post`. */
  readonly references: readonly string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

/** Every task of `mise tasks ls --json`, under its name and under each alias. */
function readMiseTasks(): Map<string, MiseTask> {
  const result = runCommand([resolveTool("mise"), "tasks", "ls", "--json"]);
  expectGateSuccess(result);
  const parsed: unknown = JSON.parse(result.stdout);
  if (!Array.isArray(parsed)) throw new Error("mise tasks ls --json: expected an array");
  const tasks = new Map<string, MiseTask>();
  for (const entry of parsed) {
    if (!isRecord(entry) || typeof entry.name !== "string") continue;
    const run: unknown[] = Array.isArray(entry.run) ? entry.run : [];
    const commands = strings(run);
    const task: MiseTask = {
      description: typeof entry.description === "string" ? entry.description : "",
      run,
      commands,
      references: [
        ...run
          .filter(isRecord)
          .flatMap((item) => (typeof item.task === "string" ? [item.task] : [])),
        ...commands.flatMap((command) => /^mise run (\S+)/.exec(command.trim())?.[1] ?? []),
        // A dependency may carry arguments after the name.
        ...[...strings(entry.depends), ...strings(entry.depends_post)].map(
          (name) => name.split(/\s+/)[0] ?? name,
        ),
      ],
    };
    for (const name of [entry.name, ...strings(entry.aliases)]) tasks.set(name, task);
  }
  return tasks;
}

/** Every task and command reached from `name` through references. Throws for a task that does not exist. */
function reach(tasks: ReadonlyMap<string, MiseTask>, name: string) {
  const reached = new Set<string>();
  const commands: string[] = [];
  const visit = (current: string) => {
    const task = tasks.get(current);
    if (task === undefined) throw new Error(`mise task "${current}" does not exist`);
    commands.push(...task.commands);
    for (const reference of task.references) {
      if (reached.has(reference)) continue;
      reached.add(reference);
      visit(reference);
    }
  };
  visit(name);
  return { tasks: reached, commands };
}

/** Tracked and untracked (not ignored) files of the repository. */
function repositoryFiles(): string[] {
  const result = runCommand([
    resolveTool("git"),
    "ls-files",
    "--cached",
    "--others",
    "--exclude-standard",
    "-z",
  ]);
  expectGateSuccess(result);
  return result.stdout.split("\0").filter((file) => file !== "");
}

// The syntax checks below parse the script with the TypeScript compiler API that the `typescript` package
// already ships (`typescript/sync`: it starts the native compiler as a child process and talks to it over a
// pipe, so it needs neither the network nor a new dependency). The script itself is never imported or run (7.10).
let sharedApi: API | undefined;
let sourceCount = 0;

afterAll(() => {
  sharedApi?.close();
});

/** Parses `source` and hands its syntax tree to `use`. The tree is only valid while `use` runs. */
function withSourceFile<T>(source: string, use: (file: SourceFile) => T): T {
  sharedApi ??= new API({ cwd: REPO_ROOT });
  sourceCount += 1;
  using lease = sharedApi.createSourceFile(`/virtual/extract-${sourceCount}.ts`, source);
  return use(lease.sourceFile);
}

function* walk(node: Node): Generator<Node> {
  yield node;
  for (const child of node.childrenIter()) yield* walk(child);
}

/** Node objects can be created again on each access, so two nodes are the same when they cover the same text. */
function sameNode(a: Node | undefined, b: Node | undefined): boolean {
  return (
    a !== undefined && b !== undefined && a.kind === b.kind && a.pos === b.pos && a.end === b.end
  );
}

/** The text of a string-like literal, or undefined for any other node. */
function literalText(node: Node): string | undefined {
  const kinds: SyntaxKind[] = [
    SyntaxKind.StringLiteral,
    SyntaxKind.NoSubstitutionTemplateLiteral,
    SyntaxKind.TemplateHead,
    SyntaxKind.TemplateMiddle,
    SyntaxKind.TemplateTail,
  ];
  return kinds.includes(node.kind) && "text" in node && typeof node.text === "string"
    ? node.text
    : undefined;
}

// What explain() may be made of (spec 004, 6.4 to 6.7). It may build text from names, counts, and the HTTP status.
// The set is closed: a construct that is not listed is a leak until someone adds it on purpose and reviews it.
const EXPLAIN_KINDS = new Set<SyntaxKind>([
  SyntaxKind.Block,
  SyntaxKind.IfStatement,
  SyntaxKind.ReturnStatement,
  SyntaxKind.VariableStatement,
  SyntaxKind.VariableDeclarationList,
  SyntaxKind.VariableDeclaration,
  SyntaxKind.ObjectBindingPattern,
  SyntaxKind.BindingElement,
  SyntaxKind.Identifier,
  SyntaxKind.PropertyAccessExpression,
  SyntaxKind.CallExpression,
  SyntaxKind.ArrayLiteralExpression,
  SyntaxKind.BinaryExpression,
  SyntaxKind.ConditionalExpression,
  SyntaxKind.TypeOfExpression,
  SyntaxKind.ParenthesizedExpression,
  SyntaxKind.StringLiteral,
  SyntaxKind.NumericLiteral,
  SyntaxKind.NoSubstitutionTemplateLiteral,
  SyntaxKind.TemplateExpression,
  SyntaxKind.TemplateHead,
  SyntaxKind.TemplateMiddle,
  SyntaxKind.TemplateTail,
  SyntaxKind.TemplateSpan,
  // operators: `instanceof`, `&&`, `||`, `===`, `!==`, and the two tokens of `a ? b : c`
  SyntaxKind.InstanceOfKeyword,
  SyntaxKind.AmpersandAmpersandToken,
  SyntaxKind.BarBarToken,
  SyntaxKind.EqualsEqualsEqualsToken,
  SyntaxKind.ExclamationEqualsEqualsToken,
  SyntaxKind.QuestionToken,
  SyntaxKind.ColonToken,
]);
/** Names that explain() may read without declaring them: the error, the classes it asks about, and a fixed text. */
const EXPLAIN_FREE_NAMES = new Set([
  "error",
  "CallFailedError",
  "ExtractFailedError",
  "ExtractConfigError",
  "APICallError",
  "Error",
  "PULL_COMMAND",
  "undefined",
]);
/** What may be read from an error: types, the failing setting, the field names, and the HTTP status. */
const EXPLAIN_PROPERTIES = new Set([
  "cause",
  "name",
  "statusCode",
  "reason",
  "violations",
  "field",
  "join",
]);
/** What may be read from `error.cause`: its type name and its HTTP status. */
const CAUSE_PROPERTIES = new Set(["name", "statusCode"]);

function kindReason(kind: SyntaxKind): string {
  return `node kind not allowed: ${formatSyntaxKind(kind)}`;
}

/** The property a binding element reads: `{ a }` reads `a`, and `{ a: b }` reads `a`. */
function bindingProperty(element: Node): string {
  if (!isBindingElement(element)) return "";
  const source = element.propertyName ?? element.name;
  return source !== undefined && isIdentifier(source) ? source.text : "";
}

/** The text of the module-level TEXT constant, the sentence that must never be copied into an output. */
function protectedTexts(file: SourceFile): string[] {
  const texts: string[] = [];
  for (const statement of file.statements) {
    if (!isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      const text = declaration.initializer ? literalText(declaration.initializer) : undefined;
      const name = isIdentifier(declaration.name) ? declaration.name.text : "";
      if (name === "TEXT" && text !== undefined && text !== "") texts.push(text);
    }
  }
  return texts;
}

/** `error.cause` may only be narrowed, or asked for its name or status. Anything else could print its message. */
function causeUseIsAllowed(access: Node): boolean {
  const parent = access.parent;
  if (isPropertyAccessExpression(parent)) {
    return sameNode(parent.expression, access) && CAUSE_PROPERTIES.has(parent.name.text);
  }
  if (isBinaryExpression(parent)) {
    return (
      parent.operatorToken.kind === SyntaxKind.InstanceOfKeyword && sameNode(parent.left, access)
    );
  }
  if (isTypeOfExpression(parent)) return true;
  if (isVariableDeclaration(parent) && isObjectBindingPattern(parent.name)) {
    return (
      sameNode(parent.initializer, access) &&
      parent.name.elements.every((element) => CAUSE_PROPERTIES.has(bindingProperty(element)))
    );
  }
  return false;
}

/** `error` itself may only be narrowed, or asked for one of the allowed properties. */
function errorUseIsAllowed(identifier: Node): boolean {
  const parent = identifier.parent;
  if (isPropertyAccessExpression(parent)) return sameNode(parent.expression, identifier);
  if (isTypeOfExpression(parent)) return true;
  return (
    isBinaryExpression(parent) &&
    parent.operatorToken.kind === SyntaxKind.InstanceOfKeyword &&
    sameNode(parent.left, identifier)
  );
}

/** `error.violations`: the field names of an ExtractFailedError, the one list that explain() may join. */
function isViolationsList(node: Node): boolean {
  return (
    isPropertyAccessExpression(node) &&
    node.name.text === "violations" &&
    isIdentifier(node.expression) &&
    node.expression.text === "error"
  );
}

/** Checks one node of explain(); `locals` are the names that explain() declares itself. */
function checkExplainNode(node: Node, locals: ReadonlySet<string>, leaks: Set<string>): void {
  if (!EXPLAIN_KINDS.has(node.kind)) leaks.add(kindReason(node.kind));

  if (isBindingElement(node)) {
    const property = bindingProperty(node);
    if (!EXPLAIN_PROPERTIES.has(property)) leaks.add(`property not allowed: ${property}`);
  }
  if (isPropertyAccessExpression(node)) {
    const property = node.name.text;
    if (!EXPLAIN_PROPERTIES.has(property)) leaks.add(`property not allowed: ${property}`);
    if (property === "cause") {
      if (!(isIdentifier(node.expression) && node.expression.text === "error")) {
        leaks.add("cause not read from error");
      }
      if (!causeUseIsAllowed(node)) leaks.add("error.cause used as a value");
    }
  }
  if (isCallExpression(node)) {
    const callee = node.expression;
    const isJoin =
      isPropertyAccessExpression(callee) &&
      callee.name.text === "join" &&
      (isArrayLiteralExpression(callee.expression) || isViolationsList(callee.expression)) &&
      node.arguments.every((argument) => isStringLiteral(argument));
    if (!isJoin) leaks.add("call not allowed");
  }
  if (isIdentifier(node)) {
    const parent = node.parent;
    // A property name, or the name that a declaration introduces: checked where they are used or read.
    if (isPropertyAccessExpression(parent) && sameNode(parent.name, node)) return;
    if (isVariableDeclaration(parent) && sameNode(parent.name, node)) return;
    if (isBindingElement(parent)) return;
    if (node.text === "error") {
      if (!errorUseIsAllowed(node)) leaks.add("error used as a value");
    } else if (!EXPLAIN_FREE_NAMES.has(node.text) && !locals.has(node.text)) {
      leaks.add(`name not allowed: ${node.text}`);
    }
  }
}

/** The name that a property access reads, or a declaration or a binding introduces: not a use of a variable. */
function isNamePosition(node: Node): boolean {
  const parent = node.parent;
  return (
    (isPropertyAccessExpression(parent) && sameNode(parent.name, node)) ||
    (isVariableDeclaration(parent) && sameNode(parent.name, node)) ||
    isBindingElement(parent)
  );
}

// What `console.log` may print (spec 004, 6.1): the model ID, the three fields, and the two token counts.
const LOG_KINDS = new Set<SyntaxKind>([
  SyntaxKind.TemplateExpression,
  SyntaxKind.TemplateHead,
  SyntaxKind.TemplateMiddle,
  SyntaxKind.TemplateTail,
  SyntaxKind.TemplateSpan,
  SyntaxKind.NoSubstitutionTemplateLiteral,
  SyntaxKind.StringLiteral,
  SyntaxKind.Identifier,
  SyntaxKind.PropertyAccessExpression,
  SyntaxKind.BinaryExpression,
  SyntaxKind.QuestionQuestionToken,
]);
const LOG_NAMES = new Set(["OLLAMA_MODEL_ID", "result"]);
const LOG_PROPERTIES = new Set([
  "task",
  "title",
  "priority",
  "dueDate",
  "usage",
  "inputTokens",
  "outputTokens",
]);
/** Ways to reach an output or run text that this check cannot follow: they are refused, not analyzed. */
const ESCAPE_NAMES = new Set(["globalThis", "eval", "Function", "require", "fetch", "Buffer"]);

function logPartIsAllowed(part: Node): boolean {
  if (!LOG_KINDS.has(part.kind)) return false;
  if (isBinaryExpression(part)) return part.operatorToken.kind === SyntaxKind.QuestionQuestionToken;
  if (!isIdentifier(part)) return true;
  const parent = part.parent;
  if (isPropertyAccessExpression(parent) && sameNode(parent.name, part)) {
    return LOG_PROPERTIES.has(part.text);
  }
  return LOG_NAMES.has(part.text);
}

/** Whether `node` is inside the declaration `function explain(...) { ... }`. */
function isInsideExplain(node: Node): boolean {
  for (
    let current: Node | undefined = node.parent;
    current !== undefined;
    current = current.parent
  ) {
    if (isFunctionDeclaration(current) && current.name?.text === "explain") return true;
  }
  return false;
}

/** The caught error may only be handed to `explain(error)`: Node prints an error that escapes, message and cause too. */
function errorEscapes(node: Node): boolean {
  const call = node.parent;
  const handedToExplain =
    isCallExpression(call) &&
    isIdentifier(call.expression) &&
    call.expression.text === "explain" &&
    call.arguments.length === 1 &&
    sameNode(call.arguments[0], node);
  return !handedToExplain && !isInsideExplain(node);
}

/**
 * Every way the script can print or end: `console` only as `console.log(...)` or `console.error(explain(error))`
 * in a statement, `process` only as `process.exitCode = n` (so `process.env` and `process.stderr.write` are
 * refused), no `throw` (Node prints an uncaught error with its message), no dynamic `import()`, and none of the
 * names in ESCAPE_NAMES.
 */
function outputLeaks(file: SourceFile, leaks: Set<string>): void {
  let errorCalls = 0;
  for (const node of walk(file)) {
    if (node.kind === SyntaxKind.ThrowStatement) leaks.add("throw in the script");
    if (isCallExpression(node) && node.expression.kind === SyntaxKind.ImportKeyword) {
      leaks.add("dynamic import");
    }
    if (!isIdentifier(node) || isNamePosition(node)) continue;
    if (ESCAPE_NAMES.has(node.text)) leaks.add(`global escape hatch: ${node.text}`);
    if (node.text === "error" && errorEscapes(node)) leaks.add("error used outside explain(error)");

    if (node.text === "process") {
      const access = node.parent;
      const assignment = access.parent;
      const allowed =
        isPropertyAccessExpression(access) &&
        sameNode(access.expression, node) &&
        access.name.text === "exitCode" &&
        isBinaryExpression(assignment) &&
        assignment.operatorToken.kind === SyntaxKind.EqualsToken &&
        sameNode(assignment.left, access) &&
        isNumericLiteral(assignment.right);
      if (!allowed) leaks.add("process used other than process.exitCode = n");
    }

    if (node.text !== "console") continue;
    const access = node.parent;
    const call = access.parent;
    if (
      !(
        isPropertyAccessExpression(access) &&
        sameNode(access.expression, node) &&
        access.questionDotToken === undefined &&
        isCallExpression(call) &&
        sameNode(call.expression, access) &&
        call.questionDotToken === undefined &&
        call.parent.kind === SyntaxKind.ExpressionStatement &&
        (access.name.text === "log" || access.name.text === "error")
      )
    ) {
      leaks.add("console used in a form the check cannot read");
      continue;
    }
    if (access.name.text === "error") {
      errorCalls += 1;
      const argument = call.arguments[0];
      const printsOnlyExplain =
        call.arguments.length === 1 &&
        argument !== undefined &&
        isCallExpression(argument) &&
        isIdentifier(argument.expression) &&
        argument.expression.text === "explain" &&
        argument.arguments.length === 1 &&
        argument.arguments.every((item) => isIdentifier(item) && item.text === "error");
      if (!printsOnlyExplain) leaks.add("console.error prints more than explain(error)");
    } else {
      for (const argument of call.arguments) {
        for (const part of walk(argument)) {
          if (!logPartIsAllowed(part)) {
            leaks.add("console.log prints something other than the model, the task, and the usage");
          }
        }
      }
    }
  }
  if (errorCalls !== 1) leaks.add("expected exactly one console.error");
}

// Module-level constants that explain() reads by name. Each is checked where it is defined, so that a value
// cannot be hidden behind a name that explain() is allowed to use.
const CONSTANT_KINDS = new Set<SyntaxKind>([
  SyntaxKind.TemplateExpression,
  SyntaxKind.TemplateHead,
  SyntaxKind.TemplateMiddle,
  SyntaxKind.TemplateTail,
  SyntaxKind.TemplateSpan,
  SyntaxKind.NoSubstitutionTemplateLiteral,
  SyntaxKind.StringLiteral,
  SyntaxKind.NumericLiteral,
  SyntaxKind.Identifier,
  SyntaxKind.PropertyAccessExpression,
  SyntaxKind.ElementAccessExpression,
]);
const SAFE_CONSTANTS: Readonly<Record<string, readonly string[]>> = {
  PULL_COMMAND: ["OLLAMA_MODEL_ID"],
};

function constantLeaks(file: SourceFile, leaks: Set<string>): void {
  for (const [name, allowed] of Object.entries(SAFE_CONSTANTS)) {
    const declarations = file.statements
      .filter(isVariableStatement)
      .flatMap((statement) => [...statement.declarationList.declarations])
      .filter((declaration) => isIdentifier(declaration.name) && declaration.name.text === name);
    const initializer = declarations[0]?.initializer;
    if (declarations.length !== 1 || initializer === undefined) {
      leaks.add(`constant not found: ${name}`);
      continue;
    }
    for (const part of walk(initializer)) {
      const badKind = !CONSTANT_KINDS.has(part.kind);
      const badName =
        isIdentifier(part) &&
        !(isPropertyAccessExpression(part.parent) && sameNode(part.parent.name, part)) &&
        !allowed.includes(part.text);
      if (badKind || badName) leaks.add(`constant not safe: ${name}`);
    }
  }
}

/**
 * Lists the ways `source` could print more than names, counts, the HTTP status, and the three fields of the
 * task, or copy the sentence into an output. The check reads the syntax tree, so a regular expression, a
 * template, a comment, an escape, or a renamed local cannot hide code from it. It proves what explain() can
 * reference, not what it prints; the real output is measured by hand (research.md R-1).
 */
function scriptLeaks(source: string): string[] {
  return withSourceFile(source, (file) => {
    const leaks = new Set<string>();

    const protectedValues = protectedTexts(file);
    if (protectedValues.length !== 1) leaks.add("TEXT constant not found");
    for (const node of walk(file)) {
      const text = literalText(node);
      if (text === undefined) continue;
      const declaration = node.parent;
      if (isVariableDeclaration(declaration) && sameNode(declaration.initializer, node)) {
        const name = isIdentifier(declaration.name) ? declaration.name.text : "";
        if (name === "TEXT") continue;
      }
      // Either direction: the whole text, or a piece of it that is long enough to mean something.
      if (protectedValues.some((v) => text.includes(v) || (text.length >= 8 && v.includes(text)))) {
        leaks.add("string copies the sentence");
      }
    }

    // `[...].join(separator)` over string pieces builds one text: check the joined text, not each piece.
    for (const node of walk(file)) {
      if (!isCallExpression(node) || !isPropertyAccessExpression(node.expression)) continue;
      const { expression: list, name } = node.expression;
      if (name.text !== "join" || !isArrayLiteralExpression(list)) continue;
      const separator = node.arguments[0];
      const separatorText = separator === undefined ? "," : (literalText(separator) ?? "\u0000");
      const joined = list.elements
        .map((element) => literalText(element) ?? "\u0000")
        .join(separatorText);
      if (protectedValues.some((value) => joined.includes(value))) {
        leaks.add("string copies the sentence");
      }
    }

    outputLeaks(file, leaks);
    constantLeaks(file, leaks);

    const explain = file.statements.find(
      (statement): statement is FunctionDeclaration =>
        isFunctionDeclaration(statement) && statement.name?.text === "explain",
    );
    if (explain?.body === undefined) {
      leaks.add("explain() not found");
      return [...leaks];
    }
    const parameter = explain.parameters[0];
    const parameterName =
      parameter !== undefined && isIdentifier(parameter.name) ? parameter.name.text : undefined;
    if (explain.parameters.length !== 1 || parameterName !== "error") {
      leaks.add("explain() must take exactly one parameter named error");
    }

    const locals = new Set<string>();
    for (const node of walk(explain.body)) {
      if (!isVariableDeclaration(node)) continue;
      if (isIdentifier(node.name)) locals.add(node.name.text);
      if (isObjectBindingPattern(node.name)) {
        for (const element of node.name.elements) {
          if (element.name !== undefined && isIdentifier(element.name))
            locals.add(element.name.text);
        }
      }
    }
    for (const node of walk(explain.body)) checkExplainNode(node, locals, leaks);
    return [...leaks];
  });
}

// Reads only the script's text and the files of the repository: no process starts and no model is called.
describe("scripts/extract-task.ts, read as text only (6.2, 6.3, 6.4, 6.5, 6.6)", {
  timeout: 1000,
}, () => {
  const code = () => stripComments(readText(SCRIPT_PATH));

  it("holds the sentence as one string constant and reads no command-line argument (6.2)", () => {
    const text = code();
    expect(
      text.match(/^const TEXT =\s*"[^"\n]*\S[^"\n]*";$/gm),
      "one const TEXT = '...'",
    ).toHaveLength(1);
    expect(text).not.toMatch(/\bargv\b/);
    expect(text).not.toContain("process.argv");
    expect(text).not.toContain("parseArgs");
  });

  it("builds the reference date from the local date parts, not from toISOString (6.2)", () => {
    const text = code();
    expect(text).toMatch(/\.getFullYear\(\)/);
    expect(text).toMatch(/\.getMonth\(\)\s*\+\s*1\b/);
    expect(text).toMatch(/\.getDate\(\)/);
    expect(text.match(/\.padStart\(2, "0"\)/g) ?? []).toHaveLength(2);
    // The three parts are joined with "-": a template `${year}-${month}-${day}` or `.join("-")`.
    expect(text).toMatch(/getFullYear\(\)\}-\$\{[^}]+\}-\$\{|\.join\("-"\)/);
    // toISOString() is UTC: it gives the day before from 0:00 to 9:00 in Japan (ADR-9).
    expect(text).not.toContain("toISOString");
  });

  it("calls extractTask once, with the sentence, a reference date, and maxRetries: 2 (6.2)", () => {
    const text = code();
    expect(text.match(/\bextractTask\(/g), "extractTask( must appear once").toHaveLength(1);
    const args = argumentsAfter(text, "extractTask(");
    expect(args, "the extractTask( arguments must be found").toBeDefined();
    expect(args).toMatch(/\btext:\s*TEXT\b/);
    expect(args).toMatch(/\breferenceDate:/);
    expect(args).toMatch(/\bmaxRetries:\s*2\b/);
  });

  it("takes the model from createOllamaModel() and names no connection or model ID (6.3)", () => {
    const text = code();
    expect(
      text.match(/\bcreateOllamaModel\(\)/g),
      "createOllamaModel() must be called",
    ).toHaveLength(1);
    expect(text).toMatch(/\bextractTask\(\s*model\b/);
  });

  it("imports the model, the extraction, and the errors it asks about by name (6.3)", () => {
    const imports = namedImports(readText(SCRIPT_PATH));
    expect(imports.get("../src/lib/ai/ollama.ts")).toEqual(
      expect.arrayContaining(["createOllamaModel", "OLLAMA_MODEL_ID"]),
    );
    expect(imports.get("../src/lib/ai/extract-task.ts")).toEqual(
      expect.arrayContaining(["extractTask", "ExtractFailedError", "ExtractConfigError"]),
    );
    expect(imports.get("../src/lib/ai/basics.ts")).toEqual(
      expect.arrayContaining(["CallFailedError"]),
    );
  });

  it("prints the six lines of a success, in order, and does not set an exit code (plan C6)", () => {
    const text = code();
    const labels = [...text.matchAll(/console\.log\(`(\w+): /g)].map((match) => match[1]);
    expect(labels).toEqual([
      "model",
      "title",
      "priority",
      "dueDate",
      "inputTokens",
      "outputTokens",
    ]);
    expect(text).toMatch(/dueDate: \$\{[^}]*\?\?\s*"none"\}/);
    expect(text).toMatch(/inputTokens: \$\{[^}]*\?\?\s*"unknown"\}/);
    expect(text).toMatch(/outputTokens: \$\{[^}]*\?\?\s*"unknown"\}/);
    expect(
      text.match(/process\.exitCode =/g),
      "exit code 1 is set once, in the catch",
    ).toHaveLength(1);
    expect(text).not.toMatch(/\bprocess\.exit\(/);
  });

  it("tells how to start Ollama and pull the model when the connection fails (6.4)", () => {
    const text = code();
    expect(text).toMatch(/const PULL_COMMAND = `ollama pull \$\{OLLAMA_MODEL_ID\}`;/);
    expect(text).toMatch(
      /error instanceof CallFailedError\s*&&\s*error\.cause instanceof APICallError/,
    );
    const branch = blockAfter(text, "statusCode === undefined");
    expect(branch, "the statusCode === undefined branch must be found").toBeDefined();
    expect(branch).toContain("ollama serve");
    expect(branch).toContain("PULL_COMMAND");
  });

  it("tells how to pull the model when Ollama answers 404 (6.5)", () => {
    const branch = blockAfter(code(), "statusCode === 404");
    expect(branch, "the statusCode === 404 branch must be found").toBeDefined();
    expect(branch).toContain("PULL_COMMAND");
    expect(branch).not.toContain("ollama serve");
  });

  it("shows the reason, and for schema-mismatch the violations, of an ExtractFailedError (6.6)", () => {
    const branch = blockAfter(code(), "error instanceof ExtractFailedError");
    expect(branch, "the ExtractFailedError branch must be found").toBeDefined();
    expect(branch).toMatch(/\berror\.reason\b/);
    expect(branch).toContain('"schema-mismatch"');
    expect(branch).toMatch(/\berror\.violations\b/);
  });

  it("names the setting of an ExtractConfigError, and only the name of any other error (6.4, 6.5)", () => {
    const text = code();
    const branch = blockAfter(text, "error instanceof ExtractConfigError");
    expect(branch, "the ExtractConfigError branch must be found").toBeDefined();
    expect(branch).toMatch(/\berror\.field\b/);
    // The last return of explain(): everything that no branch above handled.
    const last = text.slice(text.lastIndexOf("return "));
    expect(last).toMatch(/\berror\.name\b/);
    expect(last).not.toMatch(/\.(message|cause|stack)\b/);
  });

  it("prints a failure to standard error only through explain(error), and exits with 1 (6.4, 6.5, 6.6)", () => {
    const handler = blockAfter(code(), "catch (error)");
    expect(handler, "the catch block must be found").toBeDefined();
    expect(handler).toMatch(/console\.error\(explain\(error\)\);/);
    expect(handler).toMatch(/process\.exitCode = 1;/);
  });
});

// Child processes run mise, git, and the TypeScript compiler (spec 001 convention).
describe("the extract task and the script's output (6.7, 6.8, 6.9, 7.10)", {
  timeout: 120_000,
}, () => {
  it("runs one command, `node --conditions=react-server scripts/extract-task.ts` (6.8)", () => {
    const task = readMiseTasks().get("extract");
    expect(task, "mise.toml must define [tasks.extract]").toBeDefined();
    expect(task?.run).toEqual([EXTRACT_COMMAND]);
  });

  it("has a description (6.8)", () => {
    const description = readMiseTasks().get("extract")?.description ?? "";
    expect(description.trim()).not.toBe("");
  });

  it.each(["verify", "security"])("is not reached from the %s task (6.9)", (name) => {
    const { tasks, commands } = reach(readMiseTasks(), name);

    expect(tasks.size, `${name} must reach other tasks`).toBeGreaterThan(0);
    expect([...tasks]).not.toContain("extract");
    for (const command of commands) {
      expect(command, `${name} runs "${command}"`).not.toMatch(/\bmise run extract\b/);
      expect(command, `${name} runs "${command}"`).not.toContain("scripts/extract-task");
    }
  });

  it("is not referenced by the git hooks or the CI workflows (6.9)", () => {
    const files = repositoryFiles().filter(
      (file) => file === "lefthook.yml" || /^\.github\/workflows\/[^/]+\.ya?ml$/.test(file),
    );
    expect(files, "lefthook.yml and the workflows must be found").toContain("lefthook.yml");
    expect(files.length).toBeGreaterThan(1);

    for (const file of files) {
      const text = readText(file);
      expect(text, `${file} mentions the extract task`).not.toMatch(/mise run extract\b/);
      expect(text, `${file} mentions the extract script`).not.toContain("scripts/extract-task");
    }
  });

  it("reads no environment variable (6.7)", () => {
    expect(stripComments(readText(SCRIPT_PATH))).not.toContain("import.meta.env");
    expect(scriptLeaks(readText(SCRIPT_PATH))).not.toContain(
      "process used other than process.exitCode = n",
    );
  });

  it("never reads the message of an error to decide what to print (6.7)", () => {
    expect(stripComments(readText(SCRIPT_PATH))).not.toMatch(/\.message\b/);
  });

  it("explain() and every output are made only of allowed values, and none copies the sentence (6.7)", () => {
    expect(scriptLeaks(readText(SCRIPT_PATH))).toEqual([]);
  });

  // The check above reads the syntax tree. These bodies are what it must refuse, each for its own named reason:
  // every one could print the message, the request body, or the sentence of a provider error. Without the
  // reasons, a rule could be deleted and the snippet would still fail for another one.
  const STANDARD_CONSTANTS = "const PULL_COMMAND = `ollama pull #{OLLAMA_MODEL_ID}`;";
  const STANDARD_TAIL = [
    "try {",
    "  const result = await extractTask(model, { text: TEXT });",
    "  console.log(`model: #{OLLAMA_MODEL_ID}`);",
    "  console.log(`title: #{result.task.title}`);",
    '  console.log(`dueDate: #{result.task.dueDate ?? "none"}`);',
    '  console.log(`inputTokens: #{result.usage.inputTokens ?? "unknown"}`);',
    "} catch (error) {",
    "  console.error(explain(error));",
    "  process.exitCode = 1;",
    "}",
  ].join("\n");

  /** A script around `body`. The snippets write `#{` for a template placeholder, so the linter sees no `${`. */
  function scriptSource(
    body: string,
    parts: { header?: string; constants?: string; tail?: string } = {},
  ): string {
    return [
      parts.header ?? "",
      'const TEXT = "Send the quote to the client by Friday. It\'s urgent.";',
      parts.constants ?? STANDARD_CONSTANTS,
      "function explain(error: unknown): string {",
      body,
      "}",
      parts.tail ?? STANDARD_TAIL,
    ]
      .join("\n")
      .replaceAll("#{", "${");
  }

  it.each([
    ["String(error.cause)", "return String(error.cause);", "name not allowed: String"],
    [
      "JSON.stringify(error.cause)",
      "return JSON.stringify(error.cause);",
      "name not allowed: JSON",
    ],
    ["a call that is not join", "return String(error.name);", "call not allowed"],
    [
      "a join over something other than a list of strings or the violations",
      'return error.cause.join(", ");',
      "call not allowed",
    ],
    [
      "a join with an argument that is not a string",
      "return error.violations.join(error.name);",
      "call not allowed",
    ],
    ["a template with error.cause", "return `#{error.cause}`;", "error.cause used as a value"],
    [
      "a local that keeps error.cause",
      "const detail = error.cause;",
      "error.cause used as a value",
    ],
    ["error.cause plus text", 'return error.cause + "";', kindReason(SyntaxKind.PlusToken)],
    ["error.cause.message", "return error.cause.message;", "property not allowed: message"],
    ["error.message", "return error.message;", "property not allowed: message"],
    ["error.cause.toString()", "return error.cause.toString();", "property not allowed: toString"],
    ["error.stack", "return error.stack;", "property not allowed: stack"],
    [
      "the response body in a template",
      "return `#{error.cause.responseBody}`;",
      "property not allowed: responseBody",
    ],
    [
      "the request body of the cause",
      "return error.cause.requestBodyValues.prompt;",
      "property not allowed: requestBodyValues",
    ],
    [
      "the message taken by destructuring",
      "const { message } = error.cause;",
      "property not allowed: message",
    ],
    [
      "the message taken by destructuring under another name",
      "const { message: detail } = error.cause;",
      "property not allowed: message",
    ],
    [
      "a property read by index",
      "return error['cause'];",
      kindReason(SyntaxKind.ElementAccessExpression),
    ],
    [
      "a property read by index after a space",
      'return error ["cause"];',
      kindReason(SyntaxKind.ElementAccessExpression),
    ],
    [
      "a computed name in a pattern",
      "const { [key]: detail } = error.cause;",
      kindReason(SyntaxKind.ComputedPropertyName),
    ],
    ["optional chaining", "return error?.cause?.name;", kindReason(SyntaxKind.QuestionDotToken)],
    [
      "a spread of the cause",
      'return [...error.cause].join("");',
      kindReason(SyntaxKind.SpreadElement),
    ],
    ["the error itself in a list", 'return ["x", error].join(" ");', "error used as a value"],
    ["the error itself in a template", "return `#{error}`;", "error used as a value"],
    ["the error returned", "return error;", "error used as a value"],
    ["a new object", "return new String(error.name);", kindReason(SyntaxKind.NewExpression)],
    [
      "a function that reads the cause",
      "const f = () => error.cause; return f();",
      kindReason(SyntaxKind.ArrowFunction),
    ],
    [
      "a tagged template",
      "return tag`#{error.name}`;",
      kindReason(SyntaxKind.TaggedTemplateExpression),
    ],
    ["this", "return this;", kindReason(SyntaxKind.ThisKeyword)],
    [
      "the sentence in a local",
      "const detail = TEXT; return `#{detail}`;",
      "name not allowed: TEXT",
    ],
    [
      "a regular expression with a brace, then the message by index",
      'if (/}/.test("}") && error.cause instanceof Error) return error.cause["message"];',
      kindReason(SyntaxKind.RegularExpressionLiteral),
    ],
    [
      "the sentence written out as a literal",
      'return "Send the quote to the client by Friday.";',
      "string copies the sentence",
    ],
    [
      "the sentence written out in a template",
      "return `Send the quote to the client by Friday. It's urgent.`;",
      "string copies the sentence",
    ],
    [
      "the sentence inside a longer text",
      "return `Failed: #{error.name} Send the quote to the client by Friday. It's urgent.`;",
      "string copies the sentence",
    ],
    [
      "the sentence split into short pieces and joined back",
      'return ["Send ", "the ", "quote ", "to the ", "client ", "by Friday. It\'s urgent."].join("");',
      "string copies the sentence",
    ],
    [
      "the sentence split into words and joined with spaces",
      'return ["Send", "the", "quote", "to", "the", "client", "by", "Friday.", "It\'s", "urgent."].join(" ");',
      "string copies the sentence",
    ],
    ["a piece of the sentence", 'return "the client";', "string copies the sentence"],
    [
      "braces in a string, a template, a regular expression, and a comment, then the sentence",
      [
        "if (error instanceof CallFailedError) {",
        "  const a = `}`;",
        '  const b = "}"; // }',
        "  /* } */",
        '  const c = /}/.test("}");',
        "}",
        "return TEXT;",
      ].join("\n"),
      "name not allowed: TEXT",
    ],
  ])("refuses an explain() body that leaks: %s", (_name, body, reason) => {
    const leaks = scriptLeaks(scriptSource(body));
    expect(leaks, `leaks found: ${JSON.stringify(leaks)}`).toContain(reason);
  });

  it.each([
    [
      "PULL_COMMAND built from TEXT",
      { constants: 'const PULL_COMMAND = "ollama pull " + TEXT;' },
      "constant not safe: PULL_COMMAND",
    ],
    [
      "PULL_COMMAND built from TEXT in a template",
      { constants: "const PULL_COMMAND = `x #{TEXT}`;" },
      "constant not safe: PULL_COMMAND",
    ],
    [
      "PULL_COMMAND built by a call",
      { constants: "const PULL_COMMAND = String(TEXT);" },
      "constant not safe: PULL_COMMAND",
    ],
    ["PULL_COMMAND missing", { constants: "const OTHER = 1;" }, "constant not found: PULL_COMMAND"],
    [
      "optional-chained console.error with the cause",
      { tail: "try {} catch (error) { console?.error(error.cause); }" },
      "console used in a form the check cannot read",
    ],
    [
      "console['error'] with the error",
      { tail: 'try {} catch (error) { console["error"](error); }' },
      "console used in a form the check cannot read",
    ],
    [
      "the error handed to Promise.reject",
      {
        tail: "try {} catch (error) { console.error(explain(error)); await Promise.reject(error); }",
      },
      "error used outside explain(error)",
    ],
    [
      "the error stored for later",
      { tail: "try {} catch (error) { console.error(explain(error)); const kept = error; }" },
      "error used outside explain(error)",
    ],
    [
      "the cause read outside explain",
      { tail: "try {} catch (error) { console.error(explain(error)); const c = error.cause; }" },
      "error used outside explain(error)",
    ],
    [
      "console.debug with the sentence",
      { tail: "console.debug(TEXT);\ntry {} catch (error) { console.error(explain(error)); }" },
      "console used in a form the check cannot read",
    ],
    [
      "console.warn with the error",
      { tail: "try {} catch (error) { console.warn(error); console.error(explain(error)); }" },
      "console used in a form the check cannot read",
    ],
    [
      "console.error with the cause",
      { tail: "try {} catch (error) { console.error(error.cause); }" },
      "console.error prints more than explain(error)",
    ],
    [
      "console.error with the sentence added",
      { tail: "try {} catch (error) { console.error(explain(error), TEXT); }" },
      "console.error prints more than explain(error)",
    ],
    [
      "console.log with the sentence",
      { tail: "console.log(TEXT);\ntry {} catch (error) { console.error(explain(error)); }" },
      "console.log prints something other than the model, the task, and the usage",
    ],
    [
      "console.log with the error",
      { tail: "console.log(error);\ntry {} catch (error) { console.error(explain(error)); }" },
      "console.log prints something other than the model, the task, and the usage",
    ],
    [
      "console.log with the whole result object",
      {
        tail: "console.log(JSON.stringify(result));\ntry {} catch (error) { console.error(explain(error)); }",
      },
      "console.log prints something other than the model, the task, and the usage",
    ],
    [
      "console.log through a call",
      {
        tail: "console.log(String(TEXT));\ntry {} catch (error) { console.error(explain(error)); }",
      },
      "console.log prints something other than the model, the task, and the usage",
    ],
    [
      "console passed around as a value",
      { tail: "const c = console;\ntry {} catch (error) { console.error(explain(error)); }" },
      "console used in a form the check cannot read",
    ],
    [
      "console.error called twice",
      {
        tail: "try {} catch (error) { console.error(explain(error)); console.error(explain(error)); }",
      },
      "expected exactly one console.error",
    ],
    [
      "console.error never called",
      { tail: "try {} catch (error) { process.exitCode = 1; }" },
      "expected exactly one console.error",
    ],
    [
      "process.stderr.write with the cause",
      {
        tail: "try {} catch (error) { console.error(explain(error)); process.stderr.write(String(error.cause)); }",
      },
      "process used other than process.exitCode = n",
    ],
    [
      "process.stdout.write with the sentence",
      {
        tail: "process.stdout.write(TEXT);\ntry {} catch (error) { console.error(explain(error)); }",
      },
      "process used other than process.exitCode = n",
    ],
    [
      "an environment variable",
      {
        header: "const key = process.env.OPENAI_API_KEY;",
        tail: "try {} catch (error) { console.error(explain(error)); }",
      },
      "process used other than process.exitCode = n",
    ],
    [
      "process.exitCode set from a value",
      {
        tail: "try {} catch (error) { console.error(explain(error)); process.exitCode = error.cause; }",
      },
      "process used other than process.exitCode = n",
    ],
    [
      "a rethrow",
      { tail: "try {} catch (error) { console.error(explain(error)); throw error; }" },
      "throw in the script",
    ],
    [
      "a dynamic import",
      { tail: "try {} catch (error) { console.error(explain(error)); import('node:fs'); }" },
      "dynamic import",
    ],
    [
      "globalThis",
      {
        tail: "try {} catch (error) { console.error(explain(error)); globalThis.console.log(error); }",
      },
      "global escape hatch: globalThis",
    ],
  ])("refuses a script-level leak: %s", (_name, parts, reason) => {
    const leaks = scriptLeaks(scriptSource("return error.name;", parts));
    expect(leaks, `leaks found: ${JSON.stringify(leaks)}`).toContain(reason);
  });

  it("refuses a copy of the sentence anywhere in the file, such as a console call", () => {
    const source = scriptSource("return error.name;", {
      header: 'console.log("Send the quote to the client by Friday. It\'s urgent.");',
    });
    expect(scriptLeaks(source)).toContain("string copies the sentence");
  });

  it("refuses a source in which it cannot find what it checks", () => {
    const leaks = scriptLeaks("const x = 1;");
    expect(leaks).toContain("TEXT constant not found");
    expect(leaks).toContain("explain() not found");
    expect(leaks).toContain("constant not found: PULL_COMMAND");
    expect(leaks).toContain("expected exactly one console.error");
    expect(
      scriptLeaks(scriptSource("return error.name;").replace("(error:", "(problem:")),
    ).toContain("explain() must take exactly one parameter named error");
  });

  it("accepts the shape of the real function, and a rename of its locals (control)", () => {
    const safe = (detail: string) =>
      [
        "if (error instanceof CallFailedError && error.cause instanceof APICallError) {",
        "  const { statusCode } = error.cause;",
        "  if (statusCode === undefined) return `Could not connect.\\n  #{PULL_COMMAND}`;",
        '  if (statusCode === 404) return ["Pull it:", `  #{PULL_COMMAND}`].join("\\n");',
        "}",
        "if (error instanceof ExtractFailedError) {",
        '  if (error.reason === "schema-mismatch") {',
        '    return `The reply was not a task: #{error.reason} (#{error.violations.join(", ")})`;',
        "  }",
        "  return `The reply was not a task: #{error.reason}`;",
        "}",
        "if (error instanceof ExtractConfigError) return `A setting is invalid: #{error.field}`;",
        `const ${detail} = error instanceof Error ? error.name : typeof error;`,
        `return \`Unexpected error: #{${detail}}\`;`,
      ].join("\n");
    expect(scriptLeaks(scriptSource(safe("detail")))).toEqual([]);
    expect(scriptLeaks(scriptSource(safe("summary")))).toEqual([]);
  });
});
