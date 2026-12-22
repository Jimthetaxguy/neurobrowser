import assert from "node:assert/strict";
import { test } from "node:test";
import { clipSource, clipText, copyReviewedClip, configuredInbox, publicClipUrl, sameEvidence } from "./getawayClip.js";

const page = {
  url: "https://venue.example.org/hours?visit=secret#anchor",
  title: "Central Café", text: "Page body must not be copied on its own",
  document: { runtime_id: "tab-1", document_id: "venue", revision: 42 },
  collected_at_ms: 1_000_000,
};

test("Getaway clip includes only reviewed public fields and the original evidence time", () => {
  assert.deepEqual(clipSource(page), {
    schema: "getaway.clip.v1", url: "https://venue.example.org/hours",
    title: "Central Café", excerpt: "", checkedAt: new Date(page.collected_at_ms).toISOString(),
  });
  assert.equal(clipSource({ ...page, title: page.url }).title, "venue.example.org");
  assert.equal(clipText("x".repeat(149) + "🍎", 150), "x".repeat(149));
  assert.equal(clipText("é".repeat(502), 500).length, 500);
  assert.equal(clipSource({ ...page, collected_at_ms: NaN }), null);
  assert.equal(clipSource({ ...page, document: undefined }), null);
});

test("Getaway requires public HTTPS venues and discards URL parameters", () => {
  assert.equal(publicClipUrl("https://Example.com:443/café?user=1#id"), "https://example.com/caf%C3%A9");
  for (const url of [
    "file:///private", "blob:https://example.com/abc", "javascript:alert(1)", "http://example.com/",
    "https://user:secret@example.com", "https://@example.com/", "https://intranet", "https://a.local/",
    "https://a.internal", "https://localhost", "https://localhost.localdomain", "https://foo.test",
    "https://127.0.0.1", "https://10.0.0.2/", "https://[::1]", "https://2130706433", "https://[::ffff:127.0.0.1]",
    "https://example.com:4443", "https://example.com/login", "https://example.com/a;jsessionid=123",
    "https://example.com/%73ession/123", "https://example.com/a%2Flogin/123",
    "https://example.com/%2573ession/123", "https://example.com/invite/key", "https://example.com/orders/42",
    "https://example.com/" + "z/".repeat(800),
  ]) assert.equal(publicClipUrl(url), null, url);
});

test("Getaway rejects account paths and opaque tokens after decoding and normalization", () => {
  const root = "https://example.org/";
  for (const path of [
    "profile", "profile.html", "user_%70rofile", "profile%2Finfo", "staff/LOGOUT",
    "log%6fut-action", "wallet", "my-wallet", "ｗａｌｌｅｔ", "wallet%2Fpass",
    "a-".repeat(32), "b_".repeat(32) + ".html", "a%2D".repeat(32), "A".repeat(40),
  ]) {
    assert.equal(publicClipUrl(root + path + "?omit=true"), null, path);
    assert.equal(configuredInbox(root + path), null, path);
  }
  const safe = root + "a-".repeat(31) + "a";
  assert.equal(publicClipUrl(safe), safe);
  assert.equal(publicClipUrl(root + "portfolios"), root + "portfolios");
});

test("the public URL limit counts encoded characters after removing query and fragment", () => {
  const start = "https://example.org/" + "é".repeat(196);
  const exact = start + "menu";
  const encoded = new URL(exact).href;
  assert.equal(encoded.length, 1200);
  assert.equal(publicClipUrl(exact + "?source=" + "s".repeat(100) + "#part"), encoded);
  assert.equal(publicClipUrl(exact + "s"), null);
  assert.equal(configuredInbox(exact + "s"), null);
});

test("C1 controls cannot enter a reviewed title or excerpt", () => {
  for (let code = 0x7f; code <= 0x9f; code++) {
    const text = "Café" + String.fromCharCode(code) + "hours";
    assert.equal(clipSource({ ...page, title: text }).title, "Café hours");
    assert.equal(clipText(text, 500), "Café hours");
  }
});

test("Getaway rechecks the entire reviewed document and source URL before copying", () => {
  assert.equal(sameEvidence(page, { ...page, collected_at_ms: page.collected_at_ms + 500 }), true);
  for (const change of [
    { url: page.url + "new" }, { text: "Changed" }, { title: "Changed" }, { document: null },
    ...[{ runtime_id: "other" }, { document_id: "other" }, { revision: 45 }].map(change => ({
      document: { ...page.document, ...change },
    })),
  ]) assert.equal(sameEvidence(page, { ...page, ...change }), false);
});

test("WebKit receives a user-initiated clipboard request with a deferred, fail-closed payload", async () => {
  const writes = [];
  let requested = false;
  const doc = { defaultView: {
    Blob, ClipboardItem: class { constructor(items) { this.payload = items["text/plain"]; } },
    navigator: { clipboard: { write: async ([item]) => {
      requested = true;
      const blob = await item.payload;
      writes.push(await blob.text());
    } } },
  } };
  const clip = clipSource(page);
  let resolve;
  const pending = copyReviewedClip(clip, () => new Promise(done => { resolve = done; }), doc);
  assert.equal(requested, true);
  assert.deepEqual(writes, []);
  resolve(true);
  await pending;
  assert.deepEqual(writes, [JSON.stringify(clip)]);
  await assert.rejects(() => copyReviewedClip(clip, async () => false, doc), /Stale/);
  assert.equal(writes.length, 1);
});

test("the optional shared inbox shortcut requires a public HTTPS path without parameters", () => {
  assert.equal(configuredInbox("https://Example.org/team/inbox"), "https://example.org/team/inbox");
  for (const invalid of [
    undefined, "", "http://example.org/inbox", "//example.org/inbox", "https://example.org",
    "https://example.org/", "https://example.org/path/..", "https://example.org/inbox?",
    "https://example.org/inbox#", "https://example.org/inbox?token=secret", "https://example.org/inbox#code",
    "https://user:pass@example.org/inbox", "https://example.org/login/inbox",
    "https://localhost/inbox", "https://10.0.0.1/inbox", "https://host.private/inbox",
    "https://example.org/inbox%3Ftoken", "https://example.org/inbox\u0001",
  ]) assert.equal(configuredInbox(invalid), null, String(invalid));
});
