export type TemplateContext = {
  environment: Readonly<Record<string, string>>;
  data: Readonly<Record<string, string>>;
  secrets: Readonly<Record<string, string>>;
  runtime?: Readonly<Record<string, unknown>>;
};

export type TemplateError = {
  expression: string;
  message: string;
};

export type TemplateResult<T> =
  | { ok: true; value: T; secretValues: string[] }
  | { ok: false; errors: TemplateError[] };

const TEMPLATE = /\{\{\s*(env|data|secret|runtime)\.([A-Za-z_][\w.-]*)\s*\}\}/g;
const COMPLETE_TEMPLATE = /\{\{([^{}]*)\}\}/g;
const VALID_EXPRESSION = /^\s*(env|data|secret|runtime)\.([A-Za-z_][\w.-]*)\s*$/;

function syntaxErrors(template: string): TemplateError[] {
  const errors: TemplateError[] = [];
  const withoutComplete = template.replace(COMPLETE_TEMPLATE, (_token, expression: string) => {
    if (!VALID_EXPRESSION.test(expression)) {
      errors.push({
        expression: expression.trim() || "template",
        message: `Invalid template expression: {{${expression}}}`,
      });
    }
    return "";
  });
  if (/\{\{|\}\}/.test(withoutComplete)) {
    errors.push({
      expression: "template",
      message: "Invalid template expression: unmatched template braces",
    });
  }
  return errors;
}

function sourceFor(scope: string, context: TemplateContext) {
  if (scope === "env") return context.environment;
  if (scope === "data") return context.data;
  if (scope === "secret") return context.secrets;
  return context.runtime ?? {};
}

function scopeName(scope: string): string {
  if (scope === "env") return "environment";
  if (scope === "data") return "data";
  if (scope === "secret") return "secret";
  return "runtime";
}

export function resolveTemplate(
  template: string,
  context: TemplateContext
): TemplateResult<string> {
  const errors = new Map(
    syntaxErrors(template).map((error) => [error.expression, error])
  );
  const secretValues = new Set<string>();
  const value = template.replace(TEMPLATE, (_match, scope: string, name: string) => {
    const source = sourceFor(scope, context);
    if (!Object.prototype.hasOwnProperty.call(source, name)) {
      const expression = `${scope}.${name}`;
      errors.set(expression, {
        expression,
        message: `Missing ${scopeName(scope)} variable: ${name}`,
      });
      return _match;
    }
    const resolved = source[name];
    const text = typeof resolved === "string" ? resolved : JSON.stringify(resolved);
    if (scope === "secret" && text) secretValues.add(text);
    return text;
  });

  if (errors.size > 0) return { ok: false, errors: [...errors.values()] };
  return { ok: true, value, secretValues: [...secretValues] };
}

export function resolveTemplateValue(
  input: unknown,
  context: TemplateContext
): TemplateResult<unknown> {
  const errors: TemplateError[] = [];
  const secretValues = new Set<string>();

  function visit(value: unknown): unknown {
    if (typeof value === "string") {
      const result = resolveTemplate(value, context);
      if (!result.ok) {
        errors.push(...result.errors);
        return value;
      }
      result.secretValues.forEach((secret) => secretValues.add(secret));
      return result.value;
    }
    if (Array.isArray(value)) return value.map(visit);
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value).map(([key, child]) => [key, visit(child)])
      );
    }
    return value;
  }

  const value = visit(input);
  if (errors.length > 0) {
    const unique = new Map(errors.map((error) => [error.expression, error]));
    return { ok: false, errors: [...unique.values()] };
  }
  return { ok: true, value, secretValues: [...secretValues] };
}
