const assert = require("assert");
const api = require("./api.js");

// cleanBase
assert.strictEqual(api.cleanBase(""), api.DEFAULT_API);
assert.strictEqual(api.cleanBase("https://example.com/some/path/"), "https://example.com");
assert.throws(() => api.cleanBase("http://example.com"));
assert.throws(() => api.cleanBase("not a url"));

// buildRequest: dedupe, only http(s), cap at 6, cap URL length
const long = "https://x.example/" + "a".repeat(2100);
const req = api.buildRequest({
  text: "hello",
  images: ["https://a/1.jpg", "https://a/1.jpg", "javascript:alert(1)", "data:image/png;base64,AAA", long, ...Array.from({ length: 10 }, (_, i) => `https://b/${i}.jpg`)],
  url: "https://page",
});
assert.strictEqual(req.images.length, 6);
assert(req.images.every((u) => /^https?:\/\//.test(u) && u.length <= 2000));
assert.strictEqual(req.images.filter((u) => u === "https://a/1.jpg").length, 1);
assert.strictEqual(api.buildRequest({ text: "x".repeat(30000), images: [] }).text.length, 20000);

// normalizeServerResult
const n = api.normalizeServerResult({
  score: 45,
  level: "medium",
  reasons: [{ id: "a", weight: 35, label: "Photos appear in a sale listing", evidence: "Sreality: https://s" }],
  imageMatches: [{ image: "https://a/1.jpg", matches: [], cached: false }],
});
assert.deepStrictEqual(n.flags, [{ id: "a", weight: 35, label: "Photos appear in a sale listing", evidence: "Sreality: https://s" }]);
assert.deepStrictEqual(n.good, []);
assert.deepStrictEqual(n.notes, []);

assert.match(api.explainHttpError(401), /API key/);
assert.match(api.explainHttpError(429), /Rate limited/);

console.log("api tests passed");

{
  const assert = require("node:assert");
  const api = require("./api");
  const local = { score: 10, level: "low", flags: [{ label: "a" }], good: [], imageMatches: [], notes: [] };
  const server = api.normalizeServerResult({
    score: 80, level: "high",
    reasons: [{ id: "price_low", weight: 30, label: "bad" }, { id: "photos_in_sale_listing", weight: 35, label: "photo", evidence: "x" }],
    imageMatches: [], notes: ["n"],
  });
  const m = api.mergePhotoFindings(local, server);
  assert.strictEqual(m.score, 45);
  assert.strictEqual(m.level, "medium");
  assert.deepStrictEqual(m.flags.map((f) => f.label), ["a", "photo"]);
  console.log("merge ok");
}

{
  const assert = require("node:assert");
  const api = require("./api");
  const b = api.buildChatRequest([{ role: "assistant", content: "x" }, { role: "user", content: "hi" }, { role: "bogus", content: "n" }], "L", "S");
  assert.deepStrictEqual(b, { messages: [{ role: "user", content: "hi" }], listing: "L", summary: "S" });
  console.log("chat req ok");
}
