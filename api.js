/*
 * Backend client helpers (krok-rentcheck-be). No DOM / chrome.* here so they
 * can be tested in Node.
 */
(function (root) {
  const DEFAULT_API = "https://rentcheck-api.krok-ai.dev";
  const MAX_TEXT = 20000;
  const MAX_IMAGES = 6;
  const MAX_URL = 2000;

  function cleanBase(base) {
    const b = String(base || "").trim() || DEFAULT_API;
    const u = new URL(b); // throws on garbage
    if (u.protocol !== "https:") throw new Error("Backend URL must use https");
    return u.origin;
  }

  function buildRequest({ text, images, url }) {
    const imgs = [...new Set(images || [])]
      .filter((s) => typeof s === "string" && /^https?:\/\//.test(s) && s.length <= MAX_URL)
      .slice(0, MAX_IMAGES);
    const body = { text: String(text || "").slice(0, MAX_TEXT), images: imgs };
    if (url && String(url).length <= MAX_URL) body.url = String(url);
    return body;
  }

  /** Server response -> the shape the side panel renders. */
  function normalizeServerResult(r) {
    return {
      score: r.score,
      level: r.level,
      flags: (r.reasons || []).map((x) => ({ label: x.label, evidence: x.evidence || "" })),
      good: r.good || [],
      imageMatches: r.imageMatches || [],
      notes: r.notes || [],
    };
  }

  function explainHttpError(status) {
    if (status === 401) return "API key rejected. Check it in Settings.";
    if (status === 429) return "Rate limited. Try again in a minute.";
    if (status === 400) return "Server refused the request (invalid input).";
    return "Server error (" + status + ").";
  }

  const api = { DEFAULT_API, cleanBase, buildRequest, normalizeServerResult, explainHttpError };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RentcheckApi = api;
})(typeof self !== "undefined" ? self : this);
