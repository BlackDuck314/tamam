import { describe, expect, it } from "vitest";
import { canonicalize, hashCanonical, sha256Hex } from "../src/index.js";

describe("canonicalize (RFC 8785)", () => {
  it("sorts keys recursively and drops whitespace", () => {
    expect(canonicalize({ b: 1, a: { d: [3, { z: 1, y: 2 }], c: "x" } })).toBe('{"a":{"c":"x","d":[3,{"y":2,"z":1}]},"b":1}');
  });
  it("sorts by UTF-16 code units (RFC 8785 §3.2.3 example ordering)", () => {
    const input = { "\u20ac": "Euro", "\r": "CR", "\ufb33": "Hebrew", "1": "One", "\ud83d\ude00": "Smiley", "\u0080": "Control", "\u00f6": "Latin" };
    // Compare the emitted text: JSON.parse would re-order integer-like keys.
    expect(canonicalize(input)).toBe('{"\\r":"CR","1":"One","\u0080":"Control","\u00f6":"Latin","\u20ac":"Euro","\ud83d\ude00":"Smiley","\ufb33":"Hebrew"}');
  });
  it("serialises numbers per ECMAScript (RFC 8785 Appendix B samples)", () => {
    expect(canonicalize([1e-7, 0.000001, -0, 333333333.3333333, 4.5, 2e-3, 1e21 / 1e6])).toBe("[1e-7,0.000001,0,333333333.3333333,4.5,0.002,1000000000000000]");
  });
  it("rejects values that cannot round-trip", () => {
    expect(() => canonicalize(Number.NaN)).toThrow(/non-finite/);
    expect(() => canonicalize(2 ** 60)).toThrow(/unsafe/);
    expect(() => canonicalize(1e21)).toThrow(/unsafe/); // stricter than JCS on purpose: integers beyond 2^53 do not round-trip
    expect(() => canonicalize(new Date())).toThrow(/Date/);
    expect(() => canonicalize(10n)).toThrow(/unsupported/);
  });
  it("ignores undefined object members, like JSON", () => {
    expect(canonicalize({ a: undefined, b: null })).toBe('{"b":null}');
  });
  it("hash is stable across key order", () => {
    expect(hashCanonical({ x: 1, y: [true, "é"] }).equals(hashCanonical({ y: [true, "é"], x: 1 }))).toBe(true);
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
