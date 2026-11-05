import type { DocDetail } from "../detail-types";

export const BACKEND_AUTH_DETAIL: DocDetail = {
  slug: "backend-authentication",
  overviewSectionId: "backend-auth",
  title: "Backend profiles and authentication",
  description: "Create reusable backend profiles, configure multi-step sign-in, and safely reuse response values and tokens.",
  intro: [
    "A backend profile is the shared execution context for endpoints and automated tests. It owns the base URL, authentication workflow, token-path rule, saved endpoints, and the contracts assigned to that backend.",
    "Keep one profile per independently authenticated API environment. Duplicate a profile when the flow is similar but the host, tenant, or credentials must remain separate.",
  ],
  sections: [
    {
      id: "profile-setup",
      title: "Create and assign a profile",
      steps: [
        "Open Backends and add a profile with a recognizable service and environment name.",
        "Set the base URL, including any stable prefix such as /api/v1. Endpoint paths resolve against this value.",
        "Add endpoints manually or import an OpenAPI document.",
        "On a contract page, choose the profile that should provide endpoint and authentication context for that contract.",
      ],
      note: "Changing a profile affects every contract and testing workspace assigned to it. Use separate profiles for production and non-production hosts.",
    },
    {
      id: "auth-steps",
      title: "Build a sign-in workflow",
      paragraphs: [
        "Each authentication step defines a method, path, headers, and request body. Steps run in order, and every completed response can feed later steps. Mark the step that returns a signable message, then choose the response path containing that message.",
        "The final token path points into the last successful response. After sign-in, the resolved token is attached to requests through the local proxy and is not included in workspace or testing-project exports.",
      ],
      steps: [
        "Add the challenge or nonce request.",
        "Add a signing step and identify the response path whose value the wallet should sign.",
        "Reference the resulting signature and earlier response fields in subsequent step bodies.",
        "Add verification, OTP, refresh, or session-exchange steps as required.",
        "Set the token path by typing it or clicking the token field in the final response preview.",
        "Run sign-in and inspect every step response before testing endpoints.",
      ],
    },
    {
      id: "placeholders",
      title: "Runtime placeholders",
      items: [
        { term: "{{wallet}}", text: "Connected wallet address. Use it in auth bodies, endpoint bodies, or headers." },
        { term: "{{signature}}", text: "Signature produced by the most recent signing step." },
        { term: "{{chainId}}", text: "Connected chain ID. When it is the entire value, it is materialized as a number." },
        { term: "{{fingerprint}}", text: "Stable per-browser device identifier for APIs that require a client fingerprint." },
        { term: "{{token}}", text: "Current backend token resolved from the configured token path." },
        { term: "{{step2.data.nonce}}", text: "A response value from an earlier auth step, addressed by current one-based step order." },
      ],
      note: "Reordering auth steps also changes their step numbers. Review later references after every reorder.",
    },
    {
      id: "troubleshooting",
      title: "Troubleshoot sign-in",
      items: [
        { term: "A placeholder remains visible", text: "The referenced step has not run, the path is wrong, or the source value is unavailable." },
        { term: "Signing never opens", text: "Confirm the step is marked for signing and its message path resolves to a string." },
        { term: "Sign-in succeeds but requests are unauthorized", text: "Verify the final token path and confirm the API expects the configured authentication header style." },
        { term: "A step uses the wrong response", text: "Check the step number after reordering and rerun the complete workflow." },
      ],
    },
  ],
};

export const ENDPOINT_CONFIGURATION_DETAIL: DocDetail = {
  slug: "endpoint-configuration",
  overviewSectionId: "endpoints",
  title: "Configure and exercise endpoints",
  description: "Define request paths, parameters, bodies, runtime placeholders, response evidence, and reusable endpoint behavior.",
  intro: [
    "Endpoints belong to a backend profile and are reused by Play, generated test cases, suites, workflows, and AI draft generation. Accurate endpoint metadata produces safer requests and stronger generated assertions.",
  ],
  sections: [
    {
      id: "request",
      title: "Configure the request",
      items: [
        { term: "Method", text: "Choose the HTTP verb the server documents. State-changing methods receive stricter generation and execution treatment." },
        { term: "URL or path", text: "Use a relative path to resolve against the backend base URL, or an absolute URL when the endpoint intentionally targets another host." },
        { term: "Path parameters", text: "Supply values for placeholders such as /users/{id}. Imported definitions preserve required and schema evidence." },
        { term: "Query parameters", text: "Add repeated or single parameters with required metadata where available." },
        { term: "Headers", text: "Add request-specific headers. Authentication is normally attached by the backend profile instead of copied into endpoint definitions." },
        { term: "Body", text: "Use valid JSON or format the editor input. Objects, arrays, large integers, and placeholders are preserved until request materialization." },
      ],
    },
    {
      id: "runtime-values",
      title: "Resolve values at send time",
      paragraphs: [
        "Placeholders and drag bindings remain stored as references. Every Play or automated run resolves them again, so a fresh auth nonce, wallet, chain, token, endpoint response, or contract value is used without rewriting the endpoint sample.",
      ],
      code: "{\n  \"wallet\": \"{{wallet}}\",\n  \"token\": \"{{token}}\",\n  \"nonce\": \"{{step1.data.nonce}}\"\n}",
    },
    {
      id: "response-evidence",
      title: "Document response evidence",
      paragraphs: [
        "OpenAPI imports can retain documented statuses, content types, bounded schemas, and safe examples. This evidence drives baseline statuses, body-path assertions, boundary generation, and AI grounding. A response observed through Play is useful for inspection but does not silently become an authoritative contract.",
      ],
      note: "Re-import the specification when the backend contract changes. Review proposed updates before applying them.",
    },
    {
      id: "play",
      title: "Use Play safely",
      steps: [
        "Confirm the active backend, base URL, and authentication state.",
        "Review materialized path, query, header, and body values.",
        "Click Play and inspect status, duration, headers, and the flattened lossless JSON response.",
        "Drag response fields into another endpoint or contract input when you want a live binding.",
        "Create deterministic tests for behavior that should be checked repeatedly.",
      ],
    },
  ],
};

export const OPENAPI_IMPORT_DETAIL: DocDetail = {
  slug: "openapi-import",
  overviewSectionId: "swagger-import",
  title: "Import Swagger and OpenAPI",
  description: "Preview, select, and safely re-import OpenAPI 3.x or Swagger 2 operations into a backend profile.",
  intro: [
    "Import converts API contract operations into endpoint definitions without executing them. The preview stage is read-only and shows exactly what will be added or updated.",
  ],
  sections: [
    {
      id: "supported-input",
      title: "Prepare the specification",
      items: [
        { term: "Format", text: "Provide a JSON OpenAPI 3.x or Swagger 2 document by file, public HTTP/HTTPS URL, or pasted text." },
        { term: "URL import", text: "The server downloads at most 5 MB from a public address, validates every redirect, blocks private networks and embedded credentials, and passes the result through the normal preview parser." },
        { term: "Servers", text: "Choose which documented server becomes the backend base URL. Review variables and prefixes before import." },
        { term: "Operations", text: "Only concrete HTTP operations become endpoints. Tags are available as preview filters." },
        { term: "References and schemas", text: "Bounded reusable schema references are resolved; recursive, unsafe, or oversized fragments are skipped with warnings." },
      ],
    },
    {
      id: "preview",
      title: "Preview before changing the backend",
      steps: [
        "Open the backend and choose Import OpenAPI.",
        "Select a JSON file, enter a public specification URL and choose Fetch & preview, or paste the document and choose Preview specification.",
        "Review the title, version, server choices, operation count, tags, and warnings.",
        "Filter by tags and select only the operations that belong in this profile.",
        "Inspect every planned add or update before confirming.",
      ],
    },
    {
      id: "mapping",
      title: "What is imported",
      items: [
        { term: "Request contract", text: "Method, route, path/query/header/cookie parameters, required flags, content type, request schema, and safe examples." },
        { term: "Response contract", text: "Documented statuses, descriptions, content types, bounded schemas, and safe examples." },
        { term: "Identity", text: "Operations are matched deterministically so re-importing updates the same endpoint instead of creating duplicates." },
        { term: "Not inferred", text: "Credentials, live tokens, undocumented payloads, and arbitrary example secrets are never created by import." },
      ],
    },
    {
      id: "postman-har",
      title: "Import from Postman or a HAR recording",
      paragraphs: [
        "Postman / HAR, next to Import OpenAPI, accepts a Postman collection export (v2.0 or v2.1) or a HAR file saved from the browser's DevTools Network tab. Folders are flattened, collection variables such as {{baseUrl}} are resolved, :id path variables and concrete ids (numbers, UUIDs, ObjectIds) become {param} templates, and recorded calls to /orders/41 and /orders/42 collapse into one endpoint.",
        "Requests whose method and route already exist are marked \"exists · update\" and left unselected. When responses were saved or recorded, the import can create a status test per endpoint from the first successful response and group them in an \"Imported: …\" suite.",
      ],
      note: "Authorization, Cookie and API-key headers, Postman auth settings, scripts, and HAR page/asset/preflight requests are never imported. Configure authentication on the backend profile instead.",
    },
    {
      id: "reimport",
      title: "Re-import after a contract change",
      paragraphs: [
        "Preview the new specification against the same backend. Updates preserve endpoint identity and expose changed contract metadata for review. Generated cases can then be refreshed from the new evidence without duplicating untouched generated definitions.",
        "When a spec was imported from a URL, the backend remembers it and shows Refresh spec next to Import OpenAPI. Refresh re-fetches the URL and summarises what changed upstream — new, changed, unchanged, conflicting, and removed operations — before anything is applied. Endpoints the spec no longer describes are kept unless you choose to remove them.",
      ],
      note: "Keep manual samples and environment-specific values under review. The importer updates contract evidence; it should not be treated as a credential or production-data source.",
    },
  ],
};
