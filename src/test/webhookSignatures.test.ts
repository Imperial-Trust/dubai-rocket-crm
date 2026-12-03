import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  safeEqual,
  verifyElevenLabsSignature,
  verifyMetaSignature,
  verifySvixSignature,
  verifyTwilioFormSignature,
} from "../../supabase/functions/_shared/webhook-signatures";

// Expected signatures are produced with Node's crypto, independently of the
// Web Crypto implementation under test.
const body = JSON.stringify({ entry: [{ changes: [{ field: "leadgen" }] }] });

describe("safeEqual", () => {
  it("matches equal strings only", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});

describe("verifyMetaSignature", () => {
  const secret = "meta-app-secret";
  const header = "sha256=" + createHmac("sha256", secret).update(body).digest("hex");

  it("accepts a body signed with the app secret", async () => {
    expect(await verifyMetaSignature(secret, header, body)).toBe(true);
  });
  it("rejects a tampered body, a wrong secret and missing inputs", async () => {
    expect(await verifyMetaSignature(secret, header, body + " ")).toBe(false);
    expect(await verifyMetaSignature("other", header, body)).toBe(false);
    expect(await verifyMetaSignature(secret, null, body)).toBe(false);
    expect(await verifyMetaSignature(undefined, header, body)).toBe(false);
    expect(await verifyMetaSignature("", "sha256=", body)).toBe(false);
  });
});

describe("verifyElevenLabsSignature", () => {
  const secret = "el-secret";
  const now = 1_800_000_000;
  const sign = (ts: number, b = body) =>
    `t=${ts},v0=${createHmac("sha256", secret).update(`${ts}.${b}`).digest("hex")}`;

  it("accepts a fresh, correctly signed payload", async () => {
    expect(await verifyElevenLabsSignature(secret, sign(now), body, now)).toBe(true);
  });
  it("rejects stale timestamps, tampering and missing inputs", async () => {
    expect(await verifyElevenLabsSignature(secret, sign(now - 3600), body, now)).toBe(false);
    expect(await verifyElevenLabsSignature(secret, sign(now), body + "x", now)).toBe(false);
    expect(await verifyElevenLabsSignature(secret, `t=${now},v0=deadbeef`, body, now)).toBe(false);
    expect(await verifyElevenLabsSignature(secret, null, body, now)).toBe(false);
    expect(await verifyElevenLabsSignature(null, sign(now), body, now)).toBe(false);
  });
});

describe("verifySvixSignature", () => {
  const keyBytes = Buffer.from("resend-signing-key-0123456789");
  const secret = "whsec_" + keyBytes.toString("base64");
  const now = 1_800_000_000;
  const id = "msg_123";
  const sig = (ts: number) =>
    "v1," + createHmac("sha256", keyBytes).update(`${id}.${ts}.${body}`).digest("base64");
  const headers = (ts: number, signature = sig(ts)) => ({ id, timestamp: String(ts), signature });

  it("accepts a valid signature, also among several signatures and secrets", async () => {
    expect(await verifySvixSignature([secret], headers(now), body, now)).toBe(true);
    expect(await verifySvixSignature([undefined, "whsec_b3RoZXI=", secret], headers(now, `v1,AAAA ${sig(now)}`), body, now)).toBe(true);
  });
  it("rejects wrong secrets, stale timestamps, tampering and missing headers", async () => {
    expect(await verifySvixSignature(["whsec_b3RoZXI="], headers(now), body, now)).toBe(false);
    expect(await verifySvixSignature([secret], headers(now - 3600), body, now)).toBe(false);
    expect(await verifySvixSignature([secret], headers(now), body + "x", now)).toBe(false);
    expect(await verifySvixSignature([secret], { id, timestamp: String(now), signature: null }, body, now)).toBe(false);
    expect(await verifySvixSignature([], headers(now), body, now)).toBe(false);
    expect(await verifySvixSignature([undefined], headers(now), body, now)).toBe(false);
  });
});

describe("verifyTwilioFormSignature", () => {
  const token = "twilio-auth-token";
  const url = "https://example.supabase.co/functions/v1/twilio-call-status?x=1";
  const params = new URLSearchParams({ CallSid: "CA123", To: "+971500000000", CallStatus: "completed" });
  // Twilio's algorithm: URL followed by the parameters sorted by name, as name+value.
  const data = url + "CallSidCA123" + "CallStatuscompleted" + "To+971500000000";
  const header = createHmac("sha1", token).update(data).digest("base64");

  it("accepts a correctly signed callback", async () => {
    expect(await verifyTwilioFormSignature(token, header, url, params)).toBe(true);
  });
  it("rejects a different URL, changed parameters and missing inputs", async () => {
    expect(await verifyTwilioFormSignature(token, header, url + "2", params)).toBe(false);
    const changed = new URLSearchParams(params);
    changed.set("To", "+10000000000");
    expect(await verifyTwilioFormSignature(token, header, url, changed)).toBe(false);
    expect(await verifyTwilioFormSignature(token, null, url, params)).toBe(false);
    expect(await verifyTwilioFormSignature(undefined, header, url, params)).toBe(false);
  });
});
