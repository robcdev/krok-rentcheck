const $ = (id) => document.getElementById(id);

// Runs inside the page. Must be self-contained.
function extractFromPage() {
  const sel = String(window.getSelection() || "").trim();
  const bodyText = (document.body && document.body.innerText) || "";
  const text = (sel.length > 80 ? sel : bodyText).slice(0, 20000);

  // Images: prefer ones inside the selection, else the largest on the page.
  let imgs = Array.from(document.images);
  const range = window.getSelection && window.getSelection().rangeCount ? window.getSelection().getRangeAt(0) : null;
  if (sel.length > 80 && range) {
    const inSel = imgs.filter((i) => range.intersectsNode(i));
    if (inSel.length) imgs = inSel;
  }
  const list = imgs
    .filter((i) => /^https?:/.test(i.currentSrc || i.src) && i.naturalWidth >= 300 && i.naturalHeight >= 200)
    .sort((a, b) => b.naturalWidth * b.naturalHeight - a.naturalWidth * a.naturalHeight)
    .slice(0, 6)
    .map((i) => i.currentSrc || i.src);

  return { text, images: [...new Set(list)], url: location.href, usedSelection: sel.length > 80 };
}

// ---------- settings ----------

async function getSettings() {
  const s = await chrome.storage.local.get(["apiBase", "apiKey"]);
  return { apiBase: s.apiBase || "", apiKey: s.apiKey || "" };
}

function toggleSettings() {
  const box = $("settings");
  box.hidden = !box.hidden;
  $("gear").setAttribute("aria-expanded", String(!box.hidden));
}

async function loadSettingsUi() {
  const s = await getSettings();
  $("apiBase").value = s.apiBase;
  $("apiKey").value = s.apiKey;
}

async function saveSettings() {
  const msg = $("settingsMsg");
  try {
    const rawBase = $("apiBase").value.trim();
    const base = RentcheckApi.cleanBase(rawBase); // validates https
    if (base !== RentcheckApi.DEFAULT_API) {
      // Non-default backend needs an explicit host permission (user gesture: this click).
      const ok = await chrome.permissions.request({ origins: [base + "/*"] });
      if (!ok) throw new Error("Permission for that host was not granted");
    }
    await chrome.storage.local.set({
      apiBase: rawBase ? base : "",
      apiKey: $("apiKey").value.trim(),
    });
    msg.textContent = "Saved.";
  } catch (e) {
    msg.textContent = "Not saved: " + e.message;
  }
}

// ---------- backend ----------

// Google sign-in is used when the manifest has a real OAuth client ID; otherwise the API key.
function googleConfigured() {
  const id = (chrome.runtime.getManifest().oauth2 || {}).client_id || "";
  return !!id && !id.startsWith("REPLACE_");
}

function googleToken(interactive) {
  return new Promise((resolve) => {
    try {
      chrome.identity.getAuthToken({ interactive }, (t) => resolve(chrome.runtime.lastError ? null : t || null));
    } catch (e) {
      resolve(null);
    }
  });
}

async function authHeaders(s) {
  if (googleConfigured()) {
    const t = (await googleToken(false)) || (await googleToken(true));
    if (t) return { authorization: "Bearer " + t };
  }
  return s.apiKey ? { "x-api-key": s.apiKey } : null;
}

async function serverCheck(req) {
  const s = await getSettings();
  const auth = await authHeaders(s);
  if (!auth) return { skipped: true };
  const base = RentcheckApi.cleanBase(s.apiBase);
  const res = await fetch(base + "/v1/check", {
    method: "POST",
    headers: { "content-type": "application/json", ...auth },
    body: JSON.stringify(RentcheckApi.buildRequest(req)),
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) throw new Error(RentcheckApi.explainHttpError(res.status));
  return { result: RentcheckApi.normalizeServerResult(await res.json()) };
}

// ---------- rendering ----------

function li(label, small) {
  const el = document.createElement("li");
  el.textContent = label;
  if (small) {
    const s = document.createElement("small");
    s.textContent = small;
    el.appendChild(s);
  }
  return el;
}

function lensLinks(src) {
  const u = encodeURIComponent(src);
  return [
    ["Google Lens", `https://lens.google.com/uploadbyurl?url=${u}`],
    ["TinEye", `https://tineye.com/search?url=${u}`],
  ];
}

function safeHref(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}

/**
 * view = { score, level, flags[{label,evidence}], good[{label}], imageMatches[], notes[] }
 */
function render(view, images, note) {
  $("result").hidden = false;

  const badge = $("badge");
  badge.className = "badge " + view.level;
  const title = { low: "Low risk signals", medium: "Medium risk, verify", high: "High risk" }[view.level];
  badge.textContent = `${title} (${view.score}/100)`;
  const sm = document.createElement("small");
  sm.textContent = [note, ...(view.notes || [])].filter(Boolean).join(" ");
  badge.appendChild(sm);

  const flags = $("flags");
  flags.replaceChildren();
  if (!view.flags.length) flags.appendChild(li("None found"));
  view.flags.forEach((f) => flags.appendChild(li(f.label, f.evidence ? `“${f.evidence}”` : "")));

  const good = $("good");
  good.replaceChildren();
  if (!view.good.length) good.appendChild(li("None detected"));
  view.good.forEach((g) => good.appendChild(li(g.label)));

  const byImage = new Map((view.imageMatches || []).map((m) => [m.image, m]));
  const box = $("images");
  box.replaceChildren();
  if (!images.length) {
    const p = document.createElement("p");
    p.className = "hint";
    p.textContent = "No large photos found. Right-click a photo, copy its address, and paste it into Google Lens or TinEye.";
    box.appendChild(p);
  }
  images.forEach((src) => {
    const card = document.createElement("div");
    card.className = "img";
    const im = document.createElement("img");
    im.src = src;
    im.referrerPolicy = "no-referrer";
    card.appendChild(im);

    const found = byImage.get(src);
    if (found && found.matches && found.matches.length) {
      const m = document.createElement("div");
      m.className = "matches";
      found.matches.slice(0, 4).forEach((x) => {
        const href = safeHref(x.link);
        if (!href) return;
        const a = document.createElement("a");
        a.href = href;
        a.target = "_blank";
        a.rel = "noreferrer";
        const tag = document.createElement("span");
        tag.className = "tag " + (x.kind === "sale" ? "sale" : "");
        tag.textContent = x.kind === "unknown" ? x.portal : `${x.portal} · ${x.kind}`;
        a.appendChild(tag);
        a.appendChild(document.createTextNode(x.title ? x.title.slice(0, 60) : "listing"));
        m.appendChild(a);
      });
      card.appendChild(m);
    } else if (found && found.error) {
      const m = document.createElement("div");
      m.className = "matches";
      m.textContent = "Search failed for this photo.";
      card.appendChild(m);
    }

    const links = document.createElement("div");
    lensLinks(src).forEach(([name, href]) => {
      const a = document.createElement("a");
      a.textContent = name;
      a.href = href;
      a.target = "_blank";
      a.rel = "noreferrer";
      links.appendChild(a);
    });
    card.appendChild(links);
    box.appendChild(card);
  });
}

const localView = (res) => ({ ...res, imageMatches: [], notes: [] });

// ---------- chat ----------

const chat = { messages: [], listing: "", summary: "", busy: false };

function addChatBubble(role, text) {
  const d = document.createElement("div");
  d.className = "msg " + role;
  d.textContent = text;
  $("chatLog").appendChild(d);
  d.scrollIntoView({ block: "nearest" });
}

async function sendChat() {
  const input = $("chatInput");
  const text = input.value.trim();
  if (!text || chat.busy) return;
  chat.busy = true;
  input.value = "";
  $("chatMsg").textContent = "Thinking…";
  chat.messages.push({ role: "user", content: text });
  addChatBubble("user", text);
  try {
    const s = await getSettings();
    const auth = await authHeaders(s);
    if (!auth) throw new Error("Sign in with Google or add an API key in Settings (gear icon).");
    const res = await fetch(RentcheckApi.cleanBase(s.apiBase) + "/v1/chat", {
      method: "POST",
      headers: { "content-type": "application/json", ...auth },
      body: JSON.stringify(RentcheckApi.buildChatRequest(chat.messages, chat.listing, chat.summary)),
      signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) throw new Error(RentcheckApi.explainHttpError(res.status));
    const { reply } = await res.json();
    chat.messages.push({ role: "assistant", content: reply });
    addChatBubble("assistant", reply);
    $("chatMsg").textContent = "";
  } catch (e) {
    chat.messages.pop(); // let the user resend
    $("chatMsg").textContent = "Chat failed: " + e.message;
  } finally {
    chat.busy = false;
  }
}

async function runCheck({ text, images, url }, baseNote) {
  const v = chrome.runtime.getManifest().version;
  baseNote += ` [v${v}, ${images.length} photo(s), sign-in ${googleConfigured() ? "on" : "off"}]`;
  const local = localView(ListingRules.analyze({ text }));
  chat.listing = text || "";
  chat.summary = `${local.level} risk (${local.score}/100): ` + local.flags.map((f) => f.label).join("; ");
  render(local, images, baseNote);
  if (!images.length) return; // server adds nothing without photos

  const s = await getSettings();
  if (!s.apiKey && !googleConfigured()) {
    render(local, images, baseNote + " Add a backend key in Settings for the automatic photo check.");
    return;
  }
  render(local, images, baseNote + " Checking photos on the server…");
  try {
    const out = await serverCheck({ text, images, url });
    render(out.skipped ? local : RentcheckApi.mergePhotoFindings(local, out.result), images, baseNote + (out.skipped ? " Server check skipped (no sign-in or key)." : " Server check done."));
  } catch (e) {
    render(local, images, baseNote + " Photo check unavailable: " + e.message);
  }
}

async function checkPage() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id || /^(chrome|edge|about):/.test(tab.url || "")) {
    render(localView(ListingRules.analyze({ text: "" })), [], "This page can't be read. Use the paste box.");
    return;
  }
  try {
    // The tab URL is hidden without host access, so ask once for access to all https sites.
    const wanted = { origins: ["https://*/*"] };
    if (!(await chrome.permissions.contains(wanted))) {
      const ok = await chrome.permissions.request(wanted);
      if (!ok) {
        render(localView(ListingRules.analyze({ text: "" })), [], "Access was not granted, so the page can't be read. Use the paste box.");
        return;
      }
    }
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: extractFromPage });
    const note = result.usedSelection
      ? "Checked your selected text."
      : "Checked the whole page. Select just the listing for better results.";
    await runCheck(result, note);
  } catch (e) {
    render(localView(ListingRules.analyze({ text: "" })), [], "Couldn't read this page: " + e.message);
  }
}

$("check").addEventListener("click", checkPage);
$("checkPaste").addEventListener("click", () =>
  runCheck({ text: $("paste").value, images: [], url: "" }, "Checked pasted text."),
);
$("saveSettings").addEventListener("click", saveSettings);
$("gear").addEventListener("click", toggleSettings);
$("chatSend").addEventListener("click", sendChat);
$("chatInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendChat();
  }
});
loadSettingsUi();
