import type { EndpointQueryParam, HttpMethod } from "@/lib/endpoints/types";

/** A request recovered from a Postman collection or a HAR recording. */
export type ImportedRequest = {
  /** Stable within one import: method + normalised path. */
  key: string;
  name: string;
  folder: string;
  method: HttpMethod;
  /** Origin the request was made against, when known ("https://api.x.dev"). */
  origin?: string;
  /** Path template with {param} placeholders, no query string. */
  path: string;
  pathParams: Record<string, string>;
  queryParams: EndpointQueryParam[];
  headers: Record<string, string>;
  body: string;
  contentType?: string;
  /** Responses seen or saved for this request. */
  examples: Array<{ status: number; body?: string }>;
  warnings: string[];
};

export type ImportedCollection = {
  format: "postman" | "har";
  title: string;
  requests: ImportedRequest[];
  /** Most common origin across requests — a base-URL suggestion. */
  suggestedBaseUrl?: string;
  warnings: string[];
};
