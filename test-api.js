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
assert.deepStrictEqual(n.flags, [{ label: "Photos appear in a sale listing", evidence: "Sreality: https://s" }]);
assert.deepStrictEqual(n.good, []);
assert.deepStrictEqual(n.notes, []);

assert.match(api.explainHttpError(401), /API key/);
assert.match(api.explainHttpError(429), /Rate limited/);

console.log("api tests passed");
