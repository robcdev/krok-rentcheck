/*
 * Listing Guard rules. Pure functions, no DOM or chrome.* APIs, so they run
 * in the side panel and in Node tests.
 *
 * Patterns are written WITHOUT diacritics: input is normalised first, so
 * "záloha" matches /zaloha/. Covers Czech/Slovak and English.
 *
 * Weights are rough judgement calls, not trained values. Tune them.
 */
(function (root) {
  function norm(s) {
    return String(s || "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase();
  }

  // Each rule: id, weight, label, test(normalisedText, rawText) -> evidence string | null
  const RE = (re) => (t) => {
    const m = t.match(re);
    return m ? m[0] : null;
  };

  const RULES = [
    {
      id: "owner_abroad",
      weight: 30,
      label: "Owner claims to be abroad / unavailable",
      test: RE(
        /\b(owner|landlord|i am|i'm|currently)\b[^.\n]{0,40}\b(abroad|overseas|out of (the )?(country|town))\b|v zahranici|(jsem|nejsem)[^.\n]{0,20}(v zahranici|mimo cr|mimo republiku)|working abroad|pracuji v zahranici/
      ),
    },
    {
      id: "pay_before_viewing",
      weight: 40,
      label: "Asks for money before a viewing / contract",
      test: RE(
        /(rezervacni poplatek|reservation fee|booking fee|deposit (first|before|upfront)|pay (the )?deposit (first|before)|zaloha (predem|pred prohlidkou)|zaplat\w* [^.\n]{0,30}(pred|before) (prohlidk|viewing))/
      ),
    },
    {
      id: "keys_by_mail",
      weight: 40,
      label: "Keys sent by post/courier after payment",
      test: RE(
        /(klice (vam )?(posleme|poslu|zaslu|zasleme)|send (you )?the keys|keys (will be )?(sent|shipped|mailed)|keys (by|via) (post|courier|dhl|ups|fedex))/
      ),
    },
    {
      id: "risky_payment",
      weight: 35,
      label: "Untraceable payment method mentioned",
      test: RE(/(western union|moneygram|bitcoin|\bcrypto\b|usdt|gift ?card|paysafe|revolut link|platba (kartou )?pres odkaz)/),
    },
    {
      id: "no_viewing",
      weight: 35,
      label: "Viewing not possible / refused",
      test: RE(
        /(bez prohlidky|prohlidka (neni|nebude) mozna|no viewing|viewing (is )?(not possible|impossible|unavailable)|cannot show|can't show the (flat|apartment|house))/
      ),
    },
    {
      id: "offplatform",
      weight: 10,
      label: "Pushes the chat to WhatsApp / Telegram / Signal",
      test: RE(/(whats ?app|telegram|signal|viber|wechat)/),
    },
    {
      id: "urgency",
      weight: 15,
      label: "Pressure / urgency wording",
      test: RE(
        /(urgent|act (now|fast)|first (come|to pay)|many (people )?(interested|waiting)|last (chance|one)|only today|pouze dnes|spousta zajemcu|velky zajem|posledni volny|ihned zaplat|pay today)/
      ),
    },
    {
      id: "too_good",
      weight: 10,
      label: "'Too good to be true' framing",
      test: RE(/(bargain|steal|unbelievable price|neuveritelna cena|mimoradne vyhodn|vyprodej)/),
    },
    {
      id: "sold_cheap_reason",
      weight: 15,
      label: "Dramatic backstory (moving, family emergency, missionary...)",
      test: RE(/(missionary|misionar|deployed|military|army|nurse abroad|family emergency|death in the family|inherited from|relocated for work)/),
    },
  ];

  const GOOD_SIGNS = [
    { id: "viewing_ok", label: "Offers viewings", test: RE(/(prohlidk\w* (po|na) (domluv|vyzadani)|viewings? (by appointment|possible|available|welcome)|zaji(st|s)tujeme prohlidk)/) },
    { id: "contract", label: "Mentions a rental contract", test: RE(/(najemni smlouv|rental (contract|agreement)|lease (contract|agreement)|tenancy agreement)/) },
    { id: "named_street", label: "Names a street", test: RE(/(ulic[ei]|street|\bul\.)\s+[a-z]{3,}|\bpod [a-z]{4,}|\bna [a-z]{4,} \d/) },
  ];

  function parseAmount(s) {
    const n = Number(String(s).replace(/[ ., ]/g, ""));
    return Number.isFinite(n) ? n : null;
  }

  function findPrices(t) {
    const out = [];
    const re1 = /(\d{1,3}(?:[ ., ]\d{3})+|\d{4,6})\s*(?:kc|czk|,-)/g;
    const re2 = /(?:czk|kc)\s*(\d{1,3}(?:[ ., ]\d{3})+|\d{4,6})/g;
    let m;
    while ((m = re1.exec(t))) out.push(parseAmount(m[1]));
    while ((m = re2.exec(t))) out.push(parseAmount(m[1]));
    return out.filter((n) => n && n >= 1000);
  }

  // Returns the flat's area, or null when the text has no area or several different ones
  // (a whole web page mentions land, other listings, etc.; guessing gives false flags).
  function findArea(t) {
    const re = /(\d{2,3})(?:[.,]\d)?\s*(?:m2|m\u00b2|m\^2|sqm|sq\.? ?m)/g;
    const seen = new Set();
    let m;
    while ((m = re.exec(t))) {
      const n = Number(m[1]);
      if (n >= 15 && n <= 250) seen.add(n);
    }
    return seen.size === 1 ? [...seen][0] : null;
  }

  function levelFor(score) {
    if (score >= 55) return "high";
    if (score >= 25) return "medium";
    return "low";
  }

  /**
   * analyze({ text }) -> { score, level, flags[], good[], facts{} }
   */
  function analyze(input) {
    const raw = String((input && input.text) || "");
    const t = norm(raw);
    const flags = [];
    const good = [];
    let score = 0;

    for (const r of RULES) {
      const ev = r.test(t, raw);
      if (ev) {
        score += r.weight;
        flags.push({ id: r.id, weight: r.weight, label: r.label, evidence: ev.trim().slice(0, 80) });
      }
    }

    // Deposit above the legal cap (Czech law: max 3 months' rent).
    const dep = t.match(/(kauce|deposit|jistota|zaloha)[^.\n]{0,50}?(\d{1,2})\s*(?:-|\s)?\s*(mesic|month)/);
    if (dep && Number(dep[2]) >= 4) {
      score += 25;
      flags.push({ id: "deposit_cap", weight: 25, label: `Deposit of ${dep[2]} months (Czech cap is 3)`, evidence: dep[0].slice(0, 80) });
    }

    // Prices
    const prices = findPrices(t);
    const rentPrices = prices.filter((p) => p < 500000);
    const uniq = [...new Set(rentPrices)];
    if (uniq.length >= 2) {
      const lo = Math.min(...uniq);
      const hi = Math.max(...uniq);
      // Two near-identical prices (e.g. 29,000 vs 28,500) look like copy-paste edits.
      if (lo !== hi && (hi - lo) / hi < 0.1) {
        score += 10;
        flags.push({ id: "price_mismatch", weight: 10, label: "Same listing shows different prices", evidence: `${lo} vs ${hi}` });
      }
    }

    // Price per m2, only when Prague is mentioned. Thresholds are rough defaults.
    const area = findArea(raw);
    const inPrague = /(praha|prague|praze|prag)\b/.test(t);
    let perM2 = null;
    if (rentPrices.length && area && inPrague) {
      const rent = Math.max(...rentPrices);
      perM2 = Math.round(rent / area);
      if (perM2 < 200) {
        score += 30;
        flags.push({ id: "price_low", weight: 30, label: `Rent ~${perM2} CZK/m2 is very low for Prague`, evidence: `${rent} CZK / ${area} m2` });
      } else if (perM2 < 260) {
        score += 12;
        flags.push({ id: "price_lowish", weight: 12, label: `Rent ~${perM2} CZK/m2 is low for Prague, compare with Sreality`, evidence: `${rent} CZK / ${area} m2` });
      }
    }

    for (const g of GOOD_SIGNS) {
      const ev = g.test(t, raw);
      if (ev) good.push({ id: g.id, label: g.label });
    }

    score = Math.min(100, score);
    return {
      score,
      level: levelFor(score),
      flags,
      good,
      facts: { prices: uniq, area, perM2, inPrague },
    };
  }

  const api = { analyze, norm, RULES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ListingRules = api;
})(typeof self !== "undefined" ? self : this);
