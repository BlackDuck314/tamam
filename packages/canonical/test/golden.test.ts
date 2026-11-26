// JCS golden vectors (S1-01). Input is JSON *text*, parsed like any wire payload; output is the exact JCS text.
// Approval and Actor both hash through this package, so these vectors pin what a seal means.
import { createPrivateKey, createPublicKey, sign } from "node:crypto";
import { describe, expect, it } from "vitest";
import { canonicalize, sha256Hex } from "../src/index.js";
import { contentHash } from "../src/seal.js";

const GOLDEN: { name: string; input: string; jcs: string; sha256?: string }[] = [
  {
    name: "RFC 8785 §3.2.2 sample (1E30 dropped: integers beyond 2^53 are refused by design)",
    input: String.raw`{"numbers": [333333333.33333329, 4.50, 2e-3, 0.000000000000000000000000001], "string": "\u20ac$\u000F\u000aA'\u0042\u0022\u005c\\\"\/", "literals": [null, true, false]}`,
    jcs: String.raw`{"literals":[null,true,false],"numbers":[333333333.3333333,4.5,0.002,1e-27],"string":"€$\u000f\nA'B\"\\\\\"/"}`,
  },
  {
    name: "RFC 8785 §3.2.3 property sorting sample",
    input: String.raw`{"\u20ac": "Euro Sign", "\r": "Carriage Return", "\ufb33": "Hebrew Letter Dalet With Dagesh", "1": "One", "\ud83d\ude00": "Emoji: Grinning Face", "\u0080": "Control", "\u00f6": "Latin Small Letter O With Diaeresis"}`,
    jcs: '{"\\r":"Carriage Return","1":"One","\u0080":"Control","\u00f6":"Latin Small Letter O With Diaeresis","\u20ac":"Euro Sign","\ud83d\ude00":"Emoji: Grinning Face","\ufb33":"Hebrew Letter Dalet With Dagesh"}',
  },
  {
    name: "RFC 8785 Appendix B number serialisation",
    input: "[0, -0, 1, -1, 0.1, 1e-7, 1e-6, 9007199254740991, -9007199254740991, 5e-324, 1.5e-300, 123e-2, 123456789.125]",
    jcs: "[0,0,1,-1,0.1,1e-7,0.000001,9007199254740991,-9007199254740991,5e-324,1.5e-300,1.23,123456789.125]",
  },
  {
    name: "Tamam mail.send canonical payload (fictitious)",
    input: '{"op":"mail.send","to":["yusuf.rahman@example.test"],"from":"noor.haddad@example.test","cc":[],"subject":"Welcome","body":"Hello Yusuf"}',
    jcs: '{"body":"Hello Yusuf","cc":[],"from":"noor.haddad@example.test","op":"mail.send","subject":"Welcome","to":["yusuf.rahman@example.test"]}',
    sha256: "b490eb71c3ef65c379428c4bba1d486bcd21e7a574b0e49f21a8ceb1aa9a14ec",
  },
];

describe("JCS golden vectors", () => {
  for (const g of GOLDEN) {
    it(g.name, () => {
      const out = canonicalize(JSON.parse(g.input));
      expect(out).toBe(g.jcs);
      expect(canonicalize(JSON.parse(out))).toBe(out); // canonical text is a fixed point
      expect(contentHash(JSON.parse(g.input))).toBe(sha256Hex(g.jcs));
      if (g.sha256) expect(sha256Hex(g.jcs)).toBe(g.sha256);
    });
  }
  it("the deliberate deviation: integers beyond 2^53 are refused rather than serialised", () => {
    expect(() => canonicalize(JSON.parse("[1E30]"))).toThrow(/unsafe/);
  });
});

describe("Ed25519 primitive (RFC 8032 §7.1 TEST 1)", () => {
  it("node's Ed25519 reproduces the RFC signature", () => {
    const d = Buffer.from("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60", "hex").toString("base64url");
    const x = Buffer.from("d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a", "hex").toString("base64url");
    const priv = createPrivateKey({ key: { kty: "OKP", crv: "Ed25519", d, x }, format: "jwk" });
    expect(createPublicKey(priv).export({ format: "jwk" }).x).toBe(x);
    expect(sign(null, Buffer.alloc(0), priv).toString("hex")).toBe(
      "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b");
  });
});
