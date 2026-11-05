import { isHar, parseHar } from "./har";
import { isPostmanCollection, parsePostmanCollection } from "./postman";
import type { ImportedCollection } from "./types";

export type { ImportedCollection, ImportedRequest } from "./types";

/** Detects a Postman collection or HAR file and parses it. */
export function parseCollectionText(text: string): ImportedCollection {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error("The file is not valid JSON. Export the Postman collection (v2.1) or save the HAR from DevTools.");
  }
  if (isPostmanCollection(json)) return parsePostmanCollection(json);
  if (isHar(json)) return parseHar(json);
  throw new Error("Unrecognised file. Expected a Postman collection (v2.0/v2.1) or a HAR recording.");
}
