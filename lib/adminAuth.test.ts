import test from "node:test";
import assert from "node:assert/strict";
import { createAuthToken, verifyAuthToken } from "./adminAuth";

test("createAuthToken and verifyAuthToken roundtrip and reject tampering", () => {
  const token = createAuthToken({ id: "teacher_admin_1", role: "ADMIN" });
  const verified = verifyAuthToken(token);
  assert.ok(verified);
  assert.equal(verified.teacherId, "teacher_admin_1");
  assert.equal(verified.role, "ADMIN");

  // Tampering with signature must fail
  const [payload, sig] = token.split(".");
  const tamperedSig = `${sig.slice(0, -1)}${sig.endsWith("a") ? "b" : "a"}`;
  assert.equal(verifyAuthToken(`${payload}.${tamperedSig}`), null);

  // Tampering with payload must fail
  const fakePayload = Buffer.from(
    JSON.stringify({ teacherId: "other", role: "ADMIN", exp: verified.exp }),
    "utf8"
  ).toString("base64url");
  assert.equal(verifyAuthToken(`${fakePayload}.${sig}`), null);

  // Empty / malformed tokens must fail
  assert.equal(verifyAuthToken(null), null);
  assert.equal(verifyAuthToken(""), null);
  assert.equal(verifyAuthToken("not-a-valid-token"), null);
});
