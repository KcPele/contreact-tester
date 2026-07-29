import { describe, expect, test } from "vitest";
import {
  buildComprehensiveGenerationOptions,
  defaultGenerationForm,
  parseNegativeStatuses,
} from "./test-generation-model";

describe("test generation form model", () => {
  test("builds bounded options without accepting malformed status tokens", () => {
    expect(parseNegativeStatuses("400, 404, nope, 422, 404, 700")).toEqual([
      400, 404, 422,
    ]);
    expect(buildComprehensiveGenerationOptions({
      ...defaultGenerationForm,
      seed: " release-42 ",
      maxCases: 75,
      negativeStatuses: "400, 422",
      enableMutationCases: true,
      caseCategories: { ...defaultGenerationForm.caseCategories, authentication: false },
    }, true)).toMatchObject({
      seed: "release-42",
      maxCases: 75,
      hasAuthentication: true,
      negativeStatusCodes: [400, 422],
      enableMutationCases: true,
      categories: { authentication: false },
    });
  });

  test("returns safe defaults when optional numeric form values are cleared", () => {
    const options = buildComprehensiveGenerationOptions({
      ...defaultGenerationForm,
      maxCases: undefined,
      responseTimeLimitMs: undefined,
      payloadSizeLimitBytes: undefined,
      negativeStatuses: "",
    }, false);

    expect(options).toMatchObject({
      hasAuthentication: false,
      maxCases: undefined,
      responseTimeLimitMs: undefined,
      payloadSizeLimitBytes: undefined,
      negativeStatusCodes: undefined,
    });
  });
});
