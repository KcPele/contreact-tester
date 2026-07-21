type JsonObject = Record<string, unknown>;

const SWAGGER_STYLES: Record<string, { style: string; explode: boolean }> = {
  csv: { style: "form", explode: false },
  multi: { style: "form", explode: true },
  ssv: { style: "spaceDelimited", explode: false },
  pipes: { style: "pipeDelimited", explode: false },
};

const SUPPORTED_STYLES = new Set([
  "form",
  "spaceDelimited",
  "pipeDelimited",
  "deepObject",
]);

export function querySerialization(
  parameter: JsonObject,
  isSwagger2: boolean,
  name: string
): { style?: string; explode?: boolean; warning?: string } {
  let style = typeof parameter.style === "string" ? parameter.style : undefined;
  let explode =
    typeof parameter.explode === "boolean" ? parameter.explode : undefined;
  if (isSwagger2 && typeof parameter.collectionFormat === "string") {
    const format = SWAGGER_STYLES[parameter.collectionFormat];
    if (format) ({ style, explode } = format);
    else if (parameter.collectionFormat === "tsv") {
      return {
        warning: `Query parameter “${name}” uses unsupported tsv collection format.`,
      };
    }
  }
  if (style && !SUPPORTED_STYLES.has(style)) {
    return {
      warning: `Query parameter “${name}” uses unsupported ${style} serialization.`,
    };
  }
  return { style, explode };
}
