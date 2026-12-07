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
    ["Yandex", `https://yandex.com/images/search?rpt=imageview&url=${u}`],
  ];
}

function render(res, images, note) {
  $("result").hidden = false;

  const badge = $("badge");
  badge.className = "badge " + res.level;
  const title = { low: "Low risk signals", medium: "Medium risk, verify", high: "High risk" }[res.level];
  badge.textContent = `${title} (${res.score}/100)`;
  const sm = document.createElement("small");
  sm.textContent = note || "Text rules only. Photos and owner still need checking.";
  badge.appendChild(sm);

  const flags = $("flags");
  flags.replaceChildren();
  if (!res.flags.length) flags.appendChild(li("None found in the text"));
  res.flags.forEach((f) => flags.appendChild(li(f.label, f.evidence ? `“${f.evidence}”` : "")));

  const good = $("good");
  good.replaceChildren();
  if (!res.good.length) good.appendChild(li("None detected"));
  res.good.forEach((g) => good.appendChild(li(g.label)));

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

async function checkPage() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id || /^(chrome|edge|about):/.test(tab.url || "")) {
    render(ListingRules.analyze({ text: "" }), [], "This page can't be read. Use the paste box.");
    return;
  }
  try {
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: extractFromPage });
    const res = ListingRules.analyze({ text: result.text });
    const note = result.usedSelection
      ? "Checked your selected text."
      : "Checked the whole page. Select just the listing for better results.";
    render(res, result.images, note);
  } catch (e) {
    render(ListingRules.analyze({ text: "" }), [], "Couldn't read this page: " + e.message);
  }
}

$("check").addEventListener("click", checkPage);
$("checkPaste").addEventListener("click", () => {
  const text = $("paste").value;
  render(ListingRules.analyze({ text }), [], "Checked pasted text.");
});
