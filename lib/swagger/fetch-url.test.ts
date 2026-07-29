import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  createSafeLookup,
  isPublicOpenApiAddress,
  OpenApiUrlFetchError,
  validateOpenApiImportUrl,
} from "./fetch-url";

describe("OpenAPI URL import safety", () => {
  it("accepts public HTTP URLs and removes fragments", () => {
    expect(
      validateOpenApiImportUrl("https://docs.example.com/openapi.json#section").toString()
    ).toBe("https://docs.example.com/openapi.json");
  });

  it.each([
    "file:///tmp/openapi.json",
    "https://user:password@docs.example.com/openapi.json",
    "http://localhost/openapi.json",
    "http://service.internal/openapi.json",
    "http://127.0.0.1/openapi.json",
    "http://2130706433/openapi.json",
    "http://0x7f000001/openapi.json",
    "http://169.254.169.254/latest/meta-data",
    "http://[::1]/openapi.json",
  ])("blocks non-public target %s", (url) => {
    expect(() => validateOpenApiImportUrl(url)).toThrow(OpenApiUrlFetchError);
  });

  it("recognizes representative public and non-public IP address ranges", () => {
    expect(isPublicOpenApiAddress("8.8.8.8")).toBe(true);
    expect(isPublicOpenApiAddress("2606:4700:4700::1111")).toBe(true);
    for (const address of [
      "0.0.0.0",
      "10.1.2.3",
      "100.64.0.1",
      "172.16.0.1",
      "192.168.1.1",
      "198.51.100.4",
      "224.0.0.1",
      "::",
      "::1",
      "::ffff:127.0.0.1",
      "fc00::1",
      "fe80::1",
      "2001:db8::1",
    ]) {
      expect(isPublicOpenApiAddress(address)).toBe(false);
    }
  });

  it("returns every checked address when Node requests an address list", async () => {
    const addresses = [
      { address: "104.21.17.18", family: 4 },
      { address: "172.67.219.144", family: 4 },
    ];
    const safeLookup = createSafeLookup((_hostname, callback) => {
      callback(null, addresses);
    });
    const result = await new Promise<unknown>((resolve, reject) => {
      safeLookup("api.example.com", { all: true }, (error, resolvedAddresses) => {
        if (error) reject(error);
        else resolve(resolvedAddresses);
      });
    });

    expect(result).toEqual(addresses);
  });
});
