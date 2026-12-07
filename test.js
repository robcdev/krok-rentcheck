const assert = require("assert");
const { analyze } = require("./rules.js");

// 1. The listing from this chat
const real = `Byt 3+1 s obytným podkrovím, 88 m², ve vile v zeleni – Praha 8, Libeň, 29 000 Kč + energie
Pronajímám zařízený byt 3+1 ve 2. patře historické vily v ulici Pod Labuťkou.
Náklady: nájem 29 000 Kč včetně internetu. Podmínky: kauce ve výši 1 měsíčního nájmu, nájem se platí předem. Prohlídky po domluvě. Od 1.1.2027
3-bedroom flat, 88 m², Prague 8, Libeň, CZK 28,500 + utilities
Terms: deposit of one month's rent. Viewings by appointment.`;
let r = analyze({ text: real });
console.log("real-looking:", r.score, r.level, r.flags.map((f) => f.id), r.good.map((g) => g.id));
assert.strictEqual(r.level, "low");
assert(r.flags.some((f) => f.id === "price_mismatch"), "should flag 29000 vs 28500");
assert(r.good.some((g) => g.id === "viewing_ok"));

// 2. Classic scam
const scam = `URGENT! Beautiful 3+1 flat Praha 8, 90 m2, only 12 000 Kč. I am currently abroad for work (missionary).
Keys will be sent by courier after you pay the reservation fee. Contact me on WhatsApp. Many people interested, pay today. Deposit 5 months.`;
r = analyze({ text: scam });
console.log("scam:", r.score, r.level, r.flags.map((f) => f.id));
assert.strictEqual(r.level, "high");
for (const id of ["owner_abroad", "keys_by_mail", "pay_before_viewing", "offplatform", "urgency", "price_low", "deposit_cap"]) {
  assert(r.flags.some((f) => f.id === id), "missing " + id);
}

// 3. Czech scam
const cz = `Pronajmu byt 2+kk, 55 m2, Praha, 9 000 Kč. Jsem v zahraničí, klíče vám pošlu poštou. Zaplaťte zálohu před prohlídkou. Pište na Telegram.`;
r = analyze({ text: cz });
console.log("cz scam:", r.score, r.level, r.flags.map((f) => f.id));
assert.strictEqual(r.level, "high");

// 4. Empty
r = analyze({ text: "" });
assert.strictEqual(r.score, 0);

console.log("all tests passed");
