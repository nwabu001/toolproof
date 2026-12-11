import { test } from "node:test";
import assert from "node:assert/strict";
import { assertPublicUrl, isPrivateAddress } from "../src/lib/mcp/guard";

test("private and reserved addresses are recognised", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.5.4", "192.168.1.1", "169.254.169.254", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "100.64.1.1"]) {
    assert.equal(isPrivateAddress(ip), true, ip);
  }
  for (const ip of ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"]) assert.equal(isPrivateAddress(ip), false, ip);
});

test("hosted mode refuses internal targets", async () => {
  delete process.env.TOOLPROOF_ALLOW_PRIVATE_NETWORKS;
  await assert.rejects(() => assertPublicUrl("http://169.254.169.254/latest/meta-data"));
  await assert.rejects(() => assertPublicUrl("http://localhost:8080/mcp"));
  await assert.rejects(() => assertPublicUrl("http://[::1]/mcp"));
  await assert.rejects(() => assertPublicUrl("file:///etc/passwd"));
  await assert.rejects(() => assertPublicUrl("https://user:pass@example.com/mcp"));
});
