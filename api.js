/*
 * Backend client helpers (krok-rentcheck-be). No DOM / chrome.* here so they
 * can be tested in Node.
 */
(function (root) {
  const DEFAULT_API = "https://rentcheck.krok-ai.dev";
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
      flags: (r.reasons || []).map((x) => ({ id: x.id, weight: x.weight || 0, label: x.label, evidence: x.evidence || "" })),
      good: r.good || [],
      imageMatches: r.imageMatches || [],
      notes: r.notes || [],
    };
  }

  // Keep the local text analysis; add only the photo findings from the server.
  function mergePhotoFindings(local, server) {
    const extra = (server.flags || []).filter((f) => String(f.id || "").startsWith("photos_"));
    const score = Math.min(100, local.score + extra.reduce((n, f) => n + (f.weight || 0), 0));
    const level = score >= 55 ? "high" : score >= 25 ? "medium" : "low";
    return {
      ...local,
      score,
      level,
      flags: [...local.flags, ...extra.map((f) => ({ label: f.label, evidence: f.evidence || "" }))],
      imageMatches: server.imageMatches || [],
      notes: server.notes || [],
    };
  }

  function explainHttpError(status) {
    if (status === 401) return "API key rejected. Check it in Settings.";
    if (status === 429) return "Rate limited. Try again in a minute.";
    if (status === 400) return "Server refused the request (invalid input).";
    return "Server error (" + status + ").";
  }

  const api = { DEFAULT_API, cleanBase, buildRequest, normalizeServerResult, mergePhotoFindings, explainHttpError };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RentcheckApi = api;
})(typeof self !== "undefined" ? self : this);
