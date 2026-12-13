/* Duel Mentor.
   Card data: YGOPRODeck API.
     Search:  https://db.ygoprodeck.com/api/v7/cardinfo.php?fname=<name>&num=20&offset=0
     By ID:   https://db.ygoprodeck.com/api/v7/cardinfo.php?id=<id>[,<id>...]
     By name: https://db.ygoprodeck.com/api/v7/cardinfo.php?name=<exact name>
     Images:  card_images[].image_url / image_url_small from the same response
              (https://images.ygoprodeck.com/images/cards/<id>.jpg)
   Mentor notes from deck and card data.
   Cache: localStorage, so repeat searches / imports cost nothing extra. */
const YGO_API = "https://db.ygoprodeck.com/api/v7/cardinfo.php";
const CARD_CACHE_KEY = "duel-mentor-card-cache-v1";
const SEARCH_CACHE_KEY = "duel-mentor-search-cache-v1";
const DECK_SAVE_KEY = "duel-mentor-saved-deck-v1";
const ROLE_SAVE_KEY = "duel-mentor-card-roles-v1";
let autosaveEnabled = false;

/* ---------------- card roles (your tags, per card ID) ----------------
   Starter / Extender / Interaction / Other. Every copy of a tagged card
   counts in Analytics. Tags persist in this browser alongside the saved
   deck, and ride along in share links when present. */
const CARD_ROLES = ["other", "starter", "extender", "interaction"];
const ROLE_LABELS = { other: "Other", starter: "Starter", extender: "Extender", interaction: "Interaction" };
let cardRoles = new Map();
try {
  const savedRoles = JSON.parse(localStorage.getItem(ROLE_SAVE_KEY) || "{}");
  for (const [id, role] of Object.entries(savedRoles)) {
    if (CARD_ROLES.includes(role) && role !== "other") cardRoles.set(String(id), role);
  }
} catch { cardRoles = new Map(); }
function roleFor(id) { return cardRoles.get(String(id)) || "other"; }
function saveRoles() {
  try { localStorage.setItem(ROLE_SAVE_KEY, JSON.stringify(Object.fromEntries(cardRoles))); } catch { /* storage unavailable — tags still work for this visit */ }
}
function setCardRole(id, role) {
  const key = String(id);
  if (!CARD_ROLES.includes(role) || role === "other") cardRoles.delete(key);
  else cardRoles.set(key, role);
  saveRoles();
  document.querySelectorAll(`select[data-role-id="${key}"]`).forEach((sel) => { sel.value = roleFor(key); });
  updateAnalytics();
}
function applyRoleTags(tags) {
  if (!tags || !Object.keys(tags).length) return;
  cardRoles = new Map();
  for (const [id, role] of Object.entries(tags)) {
    if (CARD_ROLES.includes(role) && role !== "other") cardRoles.set(String(id), role);
  }
  saveRoles();
}

const decks = { main: [], extra: [], side: [] };
let activeDeck = "main";
let selectedCard = null; // full card object when known, else { id, name }

const $ = (id) => document.getElementById(id);
const freedom = $("freedom");

/* ---------------- card cache (localStorage) ---------------- */
let cardCache = new Map();
let searchCache = new Map();
try {
  const savedCards = JSON.parse(localStorage.getItem(CARD_CACHE_KEY) || "{}");
  for (const [id, card] of Object.entries(savedCards)) cardCache.set(String(id), card);
  const savedSearch = JSON.parse(localStorage.getItem(SEARCH_CACHE_KEY) || "{}");
  for (const [q, ids] of Object.entries(savedSearch)) searchCache.set(q, ids);
} catch { cardCache = new Map(); searchCache = new Map(); }
function saveCaches() {
  try {
    localStorage.setItem(CARD_CACHE_KEY, JSON.stringify(Object.fromEntries(cardCache)));
    localStorage.setItem(SEARCH_CACHE_KEY, JSON.stringify(Object.fromEntries(searchCache)));
  } catch { /* storage full / unavailable — the site still works, just without cache */ }
}
function normalizeCard(raw) {
  const img = (raw.card_images && raw.card_images[0]) || {};
  return {
    id: String(raw.id),
    name: raw.name || `Card ID ${raw.id}`,
    type: raw.type || "",
    frameType: (raw.frameType || "").toLowerCase(),
    desc: raw.desc || "",
    race: raw.race || "",
    attribute: raw.attribute || "",
    atk: raw.atk, def: raw.def, level: raw.level,
    linkval: raw.linkval, scale: raw.scale,
    archetype: raw.archetype || "",
    banlist: raw.banlist_info ? { tcg: raw.banlist_info.ban_tcg || null, ocg: raw.banlist_info.ban_ocg || null } : null,
    price: (() => { const p = raw.card_prices && raw.card_prices[0] ? parseFloat(raw.card_prices[0].tcgplayer_price) : NaN; return Number.isFinite(p) && p > 0 ? p : null; })(),
    image: img.image_url || `https://images.ygoprodeck.com/images/cards/${raw.id}.jpg`,
    image_small: img.image_url_small || `https://images.ygoprodeck.com/images/cards_small/${raw.id}.jpg`,
  };
}
function cacheCards(cards) {
  let changed = false;
  for (const c of cards) {
    const old = cardCache.get(c.id);
    if (!old || old.price === undefined) { cardCache.set(c.id, c); changed = true; }
  }
  if (changed) saveCaches();
  return cards;
}
async function fetchCardInfo(url) {
  const res = await fetch(url);
  if (res.status === 400) return []; // YGOPRODeck returns 400 when nothing matches
  if (!res.ok) throw new Error(`Card database returned HTTP ${res.status}`);
  const json = await res.json();
  return cacheCards((json.data || []).map(normalizeCard));
}
async function searchCards(query, filters = {}) {
  const name = (query || "").trim();
  const params = new URLSearchParams();
  if (name) params.set("fname", name);
  if (filters.type) params.set("type", filters.type);
  if (filters.attribute) params.set("attribute", filters.attribute);
  if (filters.archetype && filters.archetype.trim()) params.set("archetype", filters.archetype.trim());
  params.set("num", "20");
  params.set("offset", "0");
  const key = params.toString().toLowerCase();
  if (searchCache.has(key)) {
    const ids = searchCache.get(key);
    const cards = ids.map((id) => cardCache.get(String(id))).filter(Boolean);
    if (cards.length === ids.length && cards.every((c) => c.price !== undefined)) return cards;
  }
  const cards = await fetchCardInfo(`${YGO_API}?${params.toString()}`);
  searchCache.set(key, cards.map((c) => c.id));
  saveCaches();
  return cards;
}
function currentFilters() {
  return {
    type: $("filter-type") ? $("filter-type").value : "",
    attribute: $("filter-attribute") ? $("filter-attribute").value : "",
    archetype: $("filter-archetype") ? $("filter-archetype").value.trim() : "",
  };
}
async function fetchCardsByIds(ids) {
  const unique = [...new Set(ids.map(String))].filter((id) => /^\d+$/.test(id));
  const missing = unique.filter((id) => !cardCache.has(id) || cardCache.get(id).price === undefined);
  for (let i = 0; i < missing.length; i += 20) {
    const chunk = missing.slice(i, i + 20);
    try { await fetchCardInfo(`${YGO_API}?id=${chunk.join(",")}`); }
    catch { /* keep IDs without names; deck still works by ID */ }
  }
  return unique.map((id) => cardCache.get(id)).filter(Boolean);
}
/* ---------------- card prices (TCGplayer via YGOPRODeck card_prices) ----------------
   One source only: tcgplayer_price, in USD. Missing or "0.00" means no price:
   show nothing for that card and leave it out of the deck total. */
function cardPrice(card) {
  const known = card && (card.price !== undefined ? card : cardCache.get(String(card.id)));
  const p = known ? known.price : null;
  return typeof p === "number" && p > 0 ? p : null;
}
function formatPrice(p) { return `$${p.toFixed(2)}`; }
function deckPriceTotal() {
  let total = 0, priced = 0, unpriced = 0;
  for (const section of ["main", "extra", "side"]) {
    for (const card of decks[section]) {
      const p = cardPrice(cardCache.get(String(card.id)) || card);
      if (p === null) unpriced++;
      else { total += p; priced++; }
    }
  }
  return { total, priced, unpriced };
}
function updateDeckPrice() {
  const totalEl = $("deck-price-total");
  const noteEl = $("deck-price-note");
  if (!totalEl || !noteEl) return;
  const { total, unpriced } = deckPriceTotal();
  totalEl.textContent = `Deck total: ${formatPrice(total)}`;
  noteEl.textContent = "Prices from TCGplayer via YGOPRODeck."
    + (unpriced ? ` ${unpriced} card${unpriced === 1 ? "" : "s"} with no price ${unpriced === 1 ? "is" : "are"} not counted.` : "");
}
/* ---------------- saved deck (this browser) ----------------
   Same encoding as the share link. Autosave runs through updateCounts(),
   which every deck change already calls; it stays off until the first
   load finishes, so opening the page never wipes the saved deck. */
function saveDeck() {
  if (!autosaveEnabled) return;
  try { localStorage.setItem(DECK_SAVE_KEY, encodeDeck()); } catch { /* storage unavailable — deck still works for this visit */ }
  saveRoles();
}
async function restoreSavedDeck() {
  let saved = null;
  try { saved = localStorage.getItem(DECK_SAVE_KEY); } catch { saved = null; }
  if (!saved) return false;
  const parsed = decodeDeckHash(saved);
  const total = parsed.main.length + parsed.extra.length + parsed.side.length;
  if (!total) return false;
  applyRoleTags(parsed.roles);
  decks.main = parsed.main;
  decks.extra = parsed.extra;
  decks.side = parsed.side;
  activeDeck = "main";
  selectedCard = null;
  renderDeck();
  renderPreview();
  const allIds = [...parsed.main, ...parsed.extra, ...parsed.side].map((c) => c.id);
  await fetchCardsByIds(allIds);
  renderDeck();
  renderPreview();
  return true;
}
async function loadInitialDeck() {
  // A #deck= share link wins over the deck saved in this browser.
  autosaveEnabled = true;
  if (location.hash.startsWith("#deck=")) {
    const loaded = await loadDeckFromHash();
    if (loaded) return true;
  }
  return restoreSavedDeck();
}

/* ---------------- banlist (YGOPRODeck banlist_info — never invented) ----------------
   TCG banlist only: a card with no ban_tcg entry is Unlimited in the TCG,
   even when the OCG limits it (for example Ash Blossom is Semi-Limited in
   the OCG but Unlimited in the TCG), so the OCG status must not warn here.
   "Forbidden" is shown as "Banned". */
function banStatus(card) {
  const info = card && card.banlist;
  if (!info) return null;
  const raw = info.tcg;
  if (!raw) return null;
  const source = "TCG";
  if (raw === "Forbidden") return { label: "Banned", limit: 0, source };
  if (raw === "Limited") return { label: "Limited", limit: 1, source };
  if (raw === "Semi-Limited") return { label: "Semi-Limited", limit: 2, source };
  return null; // e.g. "Unlimited" — nothing to flag
}
function banLimitFor(card) {
  const s = banStatus(card);
  return s ? s.limit : 3;
}
function banLabelFor(card) {
  const s = banStatus(card);
  if (!s) return "";
  return s.limit === 0 ? `${s.label} (${s.source})` : `${s.label} — max ${s.limit} copy${s.limit === 1 ? "" : "ies"} (${s.source})`;
}
/* Check the whole deck (all sections together) against the banlist.
   Returns [{ card, copies, status }] for every problem card. */
function checkDeckBanlist() {
  const counts = new Map();
  for (const section of ["main", "extra", "side"]) {
    for (const card of decks[section]) counts.set(String(card.id), (counts.get(String(card.id)) || 0) + 1);
  }
  const problems = [];
  for (const [id, copies] of counts) {
    const known = cardCache.get(String(id));
    if (!known) continue; // no real data loaded for this card — never guess
    const status = banStatus(known);
    if (!status) continue;
    if (copies > status.limit) problems.push({ card: known, copies, status });
  }
  return problems;
}
function updateBanlistWarning() {
  const box = $("banlist-warning");
  if (!box) return;
  const problems = checkDeckBanlist();
  if (!problems.length) { box.hidden = true; box.replaceChildren(); return; }
  box.hidden = false;
  box.replaceChildren();
  const title = document.createElement("strong");
  title.textContent = "⚠ Banlist warning — this deck is not legal:";
  box.append(title);
  for (const p of problems) {
    const line = document.createElement("div");
    line.textContent = p.status.limit === 0
      ? `“${p.card.name}” is Banned (${p.status.source}) — remove it.`
      : `“${p.card.name}” is ${p.status.label} (${p.status.source}) — max ${p.status.limit} copy${p.status.limit === 1 ? "" : "ies"}, you have ${p.copies}.`;
    box.append(line);
  }
}

function setDbStatus(state, text) {
  const dot = $("database-dot");
  const label = $("database-status-text");
  if (dot) dot.className = `database-dot${state === "ok" ? " ok" : state === "bad" ? " bad" : ""}`;
  if (label) label.textContent = text;
}

/* ---------------- mentor ---------------- */
function updateFreedom() {
  const value = Number(freedom.value);
  let label, hint;
  if (value < 25) {
    label = "Strict";
    hint = "Prioritises legality, consistency, your stated constraints, and established card interactions.";
  } else if (value < 70) {
    label = "Collaborative";
    hint = "Follows your rules, while exploring clever options outside the obvious picks.";
  } else {
    label = "Free-roaming";
    hint = "Explores unusual engines and cross-archetype combinations. You remain in control of what gets accepted.";
  }
  $("freedom-value").textContent = label;
  $("freedom-hint").textContent = hint;
}
freedom.addEventListener("input", updateFreedom);

function addMessage(text, who = "mentor") {
  const row = document.createElement("div");
  row.className = `message ${who === "user" ? "user-message" : "mentor-message"}`;
  const avatar = document.createElement("div");
  avatar.className = "avatar";
  avatar.textContent = who === "user" ? "YOU" : "✦";
  const body = document.createElement("div");
  body.className = "message-body";
  const speaker = document.createElement("span");
  speaker.className = "speaker";
  speaker.innerHTML = who === "user" ? "DUELIST <small>JUST NOW</small>" : "DUEL MENTOR <small>JUST NOW</small>";
  const paragraph = document.createElement("p");
  paragraph.textContent = text;
  body.append(speaker, paragraph);
  row.append(avatar, body);
  $("chat").append(row);
  $("chat").scrollTop = $("chat").scrollHeight;
}

function deckStats() {
  const known = decks.main.map((c) => cardCache.get(String(c.id))).filter(Boolean);
  const monsters = known.filter((c) => /monster/i.test(c.type)).length;
  const spells = known.filter((c) => /spell/i.test(c.type)).length;
  const traps = known.filter((c) => /trap/i.test(c.type)).length;
  const arch = {};
  for (const c of known) if (c.archetype) arch[c.archetype] = (arch[c.archetype] || 0) + 1;
  const topArch = Object.entries(arch).sort((a, b) => b[1] - a[1])[0];
  return { known: known.length, unknown: decks.main.length - known.length, monsters, spells, traps, topArch };
}
function localMentorReply(prompt) {
  const p = prompt.toLowerCase();
  const s = deckStats();
  const notes = [];
  if (decks.main.length === 0) notes.push("Your Main Deck is empty — search a card and add it, or import a .ydk file, and I can read its ratios.");
  else if (decks.main.length < 40) notes.push(`Main Deck has ${decks.main.length} cards — a legal Main Deck needs 40–60 cards, so this is not tournament-legal yet.`);
  else if (decks.main.length > 60) notes.push(`Main Deck has ${decks.main.length} cards — the legal maximum is 60.`);
  else notes.push(`Main Deck has ${decks.main.length} cards, inside the legal 40–60 range.`);
  if (s.known) {
    notes.push(`From the ${s.known} cards I have real data for: ${s.monsters} monster(s), ${s.spells} spell(s), ${s.traps} trap(s).${s.unknown ? ` ${s.unknown} card(s) are still ID-only — search them to fill in their data.` : ""}`);
    if (s.topArch) notes.push(`Strongest archetype signal: ${s.topArch[0]} (${s.topArch[1]} card${s.topArch[1] === 1 ? "" : "s"}).`);
  }
  if (/burn/.test(p)) notes.push("Burn plan: you need repeatable effect damage and protection for your burn cards — check each card's real text in Card Preview before counting on it.");
  if (/graveyard|gy/.test(p)) notes.push("Graveyard plan: count how many of your cards actually send cards to, or summon from, the Graveyard — the text is what matters, not the name.");
  if (/banish/.test(p)) notes.push("Banish plan: treat the banished zone as a second hand only if your cards say so in their text.");
  if (/control|stun/.test(p)) notes.push("Control plan: you need interruption on your opponent's turn — look for Quick Effects and Traps in your real card texts.");
  return `Mentor note on “${prompt}”: ${notes.join(" ")}`;
}
function submitPrompt(prompt) {
  const clean = prompt.trim();
  if (!clean) return;
  addMessage(clean, "user");
  $("user-input").value = "";
  window.setTimeout(() => addMessage(localMentorReply(clean)), 250);
}
$("chat-form").addEventListener("submit", (event) => {
  event.preventDefault();
  submitPrompt($("user-input").value);
});
document.querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => submitPrompt(chip.dataset.prompt));
});

/* ---------------- deck state ---------------- */
function updateCounts() {
  for (const type of ["main", "extra", "side"]) {
    const count = decks[type].length;
    $(`${type}-count`).textContent = count;
    $(`${type}-tab-count`).textContent = count;
  }
  const total = Object.values(decks).reduce((sum, cards) => sum + cards.length, 0);
  $("deck-footer-text").textContent = `${total} card${total === 1 ? "" : "s"} in deck`;
  updateBanlistWarning();
  updateDeckPrice();
  saveDeck();
}
function cardDisplayName(card) {
  return card.name || (cardCache.get(String(card.id)) || {}).name || `Card ID ${card.id}`;
}
function renderDeck() {
  const list = $("card-list");
  list.replaceChildren();
  const cards = decks[activeDeck];
  $("deck-empty").hidden = cards.length > 0;
  cards.forEach((card, index) => {
    const item = document.createElement("li");
    item.className = `card-row${selectedCard === card ? " selected" : ""}`;
    const known = cardCache.get(String(card.id));
    if (known && known.image_small) {
      const thumb = document.createElement("img");
      thumb.src = known.image_small; thumb.alt = known.name; thumb.loading = "lazy";
      item.append(thumb);
    }
    const number = document.createElement("span");
    number.className = "card-number";
    number.textContent = String(index + 1).padStart(2, "0");
    const name = document.createElement("span");
    name.className = "card-name";
    name.textContent = cardDisplayName(card);
    const knownCard = cardCache.get(String(card.id));
    if (knownCard && banStatus(knownCard)) {
      const badge = document.createElement("span");
      badge.className = `ban-badge ban-${banStatus(knownCard).label.toLowerCase().replace(" ", "-")}`;
      badge.textContent = banStatus(knownCard).label;
      name.append(" ", badge);
    }
    const id = document.createElement("span");
    id.className = "card-id";
    id.textContent = card.id;
    const rowPrice = cardPrice(knownCard || card);
    let priceEl = null;
    if (rowPrice !== null) {
      priceEl = document.createElement("span");
      priceEl.className = "card-price";
      priceEl.textContent = formatPrice(rowPrice);
    }
    const remove = document.createElement("button");
    remove.className = "remove-card";
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label", "Remove card");
    remove.addEventListener("click", (event) => {
      event.stopPropagation();
      decks[activeDeck].splice(index, 1);
      if (selectedCard === card) selectedCard = null;
      renderDeck();
      updateCounts();
      renderPreview();
    });
    item.addEventListener("click", () => {
      selectedCard = card;
      renderDeck();
      renderPreview();
    });
    let roleSelect = null;
    if (activeDeck === "main") {
      roleSelect = document.createElement("select");
      roleSelect.className = "role-select";
      roleSelect.dataset.roleId = String(card.id);
      roleSelect.setAttribute("aria-label", `Role for ${cardDisplayName(card)}`);
      for (const role of CARD_ROLES) {
        const option = document.createElement("option");
        option.value = role;
        option.textContent = ROLE_LABELS[role];
        roleSelect.append(option);
      }
      roleSelect.value = roleFor(card.id);
      roleSelect.addEventListener("click", (event) => event.stopPropagation());
      roleSelect.addEventListener("change", (event) => {
        event.stopPropagation();
        setCardRole(card.id, roleSelect.value);
      });
    }
    if (priceEl) item.append(number, name, priceEl, id);
    else item.append(number, name, id);
    if (roleSelect) item.append(roleSelect);
    item.append(remove);
    list.append(item);
  });
  updateCounts();
}
function frameClass(card) {
  const f = (card.frameType || "").toLowerCase();
  if (f.includes("fusion")) return "frame-fusion";
  if (f.includes("synchro")) return "frame-synchro";
  if (f.includes("xyz")) return "frame-xyz";
  if (f.includes("link")) return "frame-link";
  if (f.includes("spell")) return "frame-spell";
  if (f.includes("trap")) return "frame-trap";
  if (f.includes("effect")) return "frame-effect";
  return "frame-normal";
}
function mentorNoteFor(card) {
  if (!card.desc) return "Real card text not loaded yet — search this card to load it from YGOPRODeck.";
  const parts = [];
  if (card.archetype) parts.push(`Archetype: ${card.archetype}.`);
  if (/monster/i.test(card.type) && card.atk !== undefined) parts.push(`ATK ${card.atk} / DEF ${card.def}, Level ${card.level || "—"}, ${card.attribute || ""} ${card.race || ""}.`);
  if (/spell|trap/i.test(card.type)) parts.push("This is a Spell/Trap — it goes in the Main Deck (or Side Deck), never the Extra Deck.");
  if (["fusion", "synchro", "xyz", "link"].some((t) => (card.frameType || "").includes(t))) parts.push("This is an Extra Deck monster — it belongs in the Extra Deck, max 15 cards.");
  const ban = banLabelFor(card);
  if (ban) parts.push(`Banlist: ${ban}.`);
  parts.push("Mentor note.");
  return parts.join(" ");
}
function renderPreview() {
  const preview = $("card-preview");
  const addRow = $("ygo-add-row");
  if (!selectedCard) {
    preview.innerHTML = '<div class="card-orbit">✧</div><span>AWAITING A CARD</span><p>Search for a card above, or select a card in your deck to inspect it.</p>';
    addRow.hidden = true;
    $("mentor-note").textContent = "Search for a real card to see its official text and a mentor note on it.";
    return;
  }
  const known = cardCache.get(String(selectedCard.id));
  const card = known || selectedCard;
  if (!known && /^\d+$/.test(String(selectedCard.id))) {
    // Try to resolve this ID once, then re-render if it is still selected.
    fetchCardsByIds([String(selectedCard.id)]).then(() => {
      if (selectedCard && String(selectedCard.id) === String(card.id)) { renderDeck(); renderPreview(); }
    }).catch(() => {});
  }
  if (!card.desc) {
    preview.innerHTML = "";
    const icon = document.createElement("div");
    icon.className = "card-orbit"; icon.textContent = "◇";
    const title = document.createElement("strong");
    title.textContent = cardDisplayName(card);
    const id = document.createElement("span");
    id.textContent = `CARD ID ${card.id}`;
    preview.append(icon, title, id);
    addRow.hidden = true;
    $("mentor-note").textContent = "Real card text not loaded yet — search this card to load it from YGOPRODeck.";
    return;
  }
  preview.innerHTML = "";
  const frame = document.createElement("div");
  frame.className = `ygo-card ${frameClass(card)}`;
  const nameEl = document.createElement("div");
  nameEl.className = "ygo-card-name"; nameEl.textContent = card.name;
  const img = document.createElement("img");
  img.src = card.image; img.alt = card.name; img.loading = "lazy";
  img.onerror = () => { img.style.display = "none"; };
  const stats = document.createElement("div");
  stats.className = "ygo-card-stats";
  const statBits = [];
  if (card.attribute) statBits.push(card.attribute);
  if (card.race) statBits.push(card.race);
  if (card.level) statBits.push(`★ Lv ${card.level}`);
  if (card.linkval) statBits.push(`LINK-${card.linkval}`);
  if (card.atk !== undefined && card.atk !== null) statBits.push(`ATK ${card.atk}`);
  if (card.def !== undefined && card.def !== null) statBits.push(`DEF ${card.def}`);
  if (card.scale) statBits.push(`Scale ${card.scale}`);
  stats.textContent = statBits.join("  ·  ");
  const price = cardPrice(card);
  let priceline = null;
  if (price !== null) {
    priceline = document.createElement("div");
    priceline.className = "ygo-priceline";
    priceline.textContent = `Price: ${formatPrice(price)} (TCGplayer via YGOPRODeck)`;
  }
  const ban = banLabelFor(card);
  let banline = null;
  if (ban) {
    banline = document.createElement("div");
    banline.className = "ygo-banline";
    banline.textContent = `⚠ Banlist: ${ban}`;
  }
  const text = document.createElement("div");
  text.className = "ygo-card-text";
  const typeEl = document.createElement("span");
  typeEl.className = "ygo-type"; typeEl.textContent = card.type;
  text.append(typeEl, document.createTextNode(card.desc));
  frame.append(nameEl, img, stats);
  if (priceline) frame.append(priceline);
  if (banline) frame.append(banline);
  frame.append(text);
  preview.append(frame);
  addRow.hidden = false;
  $("mentor-note").textContent = mentorNoteFor(card);
}

/* ---------------- card search (YGOPRODeck) ---------------- */
function setSearchStatus(text, isError = false) {
  const el = $("card-search-status");
  el.textContent = text;
  el.classList.toggle("error", isError);
}
$("card-search-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const query = $("card-search-input").value.trim();
  const filters = currentFilters();
  const hasFilters = Boolean(filters.type || filters.attribute || filters.archetype);
  if (query.length === 1) { setSearchStatus("Type at least 2 characters, or clear the name and search with filters only.", true); return; }
  if (!query && !hasFilters) { setSearchStatus("Type a card name, or pick a type, attribute, or archetype filter.", true); return; }
  const resultsEl = $("card-search-results");
  resultsEl.replaceChildren();
  const what = [query ? `“${query}”` : "", filters.type, filters.attribute, filters.archetype].filter(Boolean).join(" · ");
  setSearchStatus(`Searching YGOPRODeck for ${what}…`);
  try {
    const cards = await searchCards(query, filters);
    setDbStatus("ok", "YGOPRODeck — Connected.");
    if (!cards.length) {
      setSearchStatus(`No cards found for ${what}. Check the spelling and filters, then try again.`, true);
      return;
    }
    setSearchStatus(`${cards.length} result${cards.length === 1 ? "" : "s"} — click one to preview it, then add it to a deck.`);
    for (const card of cards) {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button"; btn.className = "search-result";
      const thumb = document.createElement("img");
      thumb.src = card.image_small; thumb.alt = card.name; thumb.loading = "lazy";
      const name = document.createElement("span");
      name.className = "sr-name"; name.textContent = card.name;
      const type = document.createElement("span");
      type.className = "sr-type"; type.textContent = card.type;
      btn.append(thumb, name, type);
      btn.addEventListener("click", () => {
        selectedCard = card;
        renderPreview();
        document.querySelector(".card-panel")?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
      });
      li.append(btn);
      resultsEl.append(li);
    }
  } catch (err) {
    setDbStatus("bad", "YGOPRODeck — unavailable right now.");
    setSearchStatus("Card database unavailable — check your connection and try again. No card data was invented.", true);
  }
});

$("clear-filters").addEventListener("click", () => {
  $("filter-type").value = "";
  $("filter-attribute").value = "";
  $("filter-archetype").value = "";
  setSearchStatus("Filters cleared. Type a card name, pick filters, or both.");
});

/* Add the previewed card to a deck — with real YGO limits */
function isExtraDeckCard(card) {
  return ["fusion", "synchro", "xyz", "link"].some((t) => (card.frameType || "").includes(t));
}
document.querySelectorAll("[data-add-deck]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const section = btn.dataset.addDeck;
    const card = selectedCard && cardCache.get(String(selectedCard.id));
    if (!card) { setSearchStatus("Search for a real card first — only real cards can be added.", true); return; }
    const extra = isExtraDeckCard(card);
    if (extra && section !== "extra") { setSearchStatus(`“${card.name}” is an Extra Deck monster — add it to the Extra Deck.`, true); return; }
    if (!extra && section === "extra") { setSearchStatus(`“${card.name}” is not an Extra Deck card — add it to the Main or Side Deck.`, true); return; }
    const limit = section === "main" ? 60 : 15;
    if (decks[section].length >= limit) { setSearchStatus(`The ${section} Deck is full (max ${limit} cards).`, true); return; }
    const copies = Object.values(decks).flat().filter((c) => String(c.id) === String(card.id)).length;
    if (copies >= 3) { setSearchStatus(`“${card.name}” is already at 3 copies — the legal maximum.`, true); return; }
    decks[section].push({ id: card.id, name: card.name });
    activeDeck = section;
    document.querySelectorAll(".deck-tab").forEach((tab) => {
      const active = tab.dataset.deck === section;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
    });
    renderDeck();
    renderPreview();
    setSearchStatus(`Added “${card.name}” to the ${section} Deck (${decks[section].length} cards there).`);
  });
});

document.querySelectorAll(".deck-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    activeDeck = tab.dataset.deck;
    document.querySelectorAll(".deck-tab").forEach((item) => {
      const active = item === tab;
      item.classList.toggle("active", active);
      item.setAttribute("aria-selected", String(active));
    });
    selectedCard = null;
    renderDeck();
    renderPreview();
  });
});

$("import-button").addEventListener("click", () => $("ydk-file").click());
$("ydk-file").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const contents = await file.text();
    const parsed = parseYDK(contents);
    decks.main = parsed.main;
    decks.extra = parsed.extra;
    decks.side = parsed.side;
    activeDeck = "main";
    selectedCard = null;
    document.querySelectorAll(".deck-tab").forEach((tab) => {
      const active = tab.dataset.deck === activeDeck;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
    });
    renderDeck();
    renderPreview();
    addMessage(`Imported ${file.name}: ${parsed.main.length} Main, ${parsed.extra.length} Extra, ${parsed.side.length} Side Deck entries. Looking up real card names…`, "mentor");
    const allIds = [...parsed.main, ...parsed.extra, ...parsed.side].map((c) => c.id);
    const found = await fetchCardsByIds(allIds);
    setDbStatus(found.length ? "ok" : "bad", found.length ? "YGOPRODeck — Connected." : "YGOPRODeck — unavailable right now.");
    renderDeck();
    renderPreview();
    addMessage(`Card lookup finished: ${found.length} different cards matched real cards in YGOPRODeck (${allIds.length} cards in total, counting copies).${found.length < new Set(allIds).size ? " The rest stay as ID-only entries — no names were invented." : ""}`, "mentor");
  } catch {
    addMessage("I couldn't read that file. Please check that it is a valid YDK text file.", "mentor");
  }
  event.target.value = "";
});

function parseYDK(text) {
  const result = { main: [], extra: [], side: [] };
  let section = "main";
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === "#extra") { section = "extra"; continue; }
    if (line === "!side") { section = "side"; continue; }
    if (!line || line.startsWith("#")) continue;
    if (/^\d+$/.test(line)) result[section].push({ id: line, name: "" });
  }
  return result;
}

function deckExportFilename() {
  const arch = {};
  for (const card of [...decks.main, ...decks.extra, ...decks.side]) {
    const known = cardCache.get(String(card.id));
    if (known && known.archetype) arch[known.archetype] = (arch[known.archetype] || 0) + 1;
  }
  const topArch = Object.entries(arch).sort((a, b) => b[1] - a[1])[0];
  const slug = topArch
    ? topArch[0].toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    : "duel-mentor-deck";
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return `${slug}-${decks.main.length}main-${decks.extra.length}extra-${decks.side.length}side-${date}.ydk`;
}
function buildYDKText() {
  const lines = ["#Created by Duel Mentor", "#tags=", "#main"];
  decks.main.forEach((card) => lines.push(card.id));
  lines.push("#extra");
  decks.extra.forEach((card) => lines.push(card.id));
  lines.push("!side");
  decks.side.forEach((card) => lines.push(card.id));
  return lines.join("\n") + "\n";
}
$("export-button").addEventListener("click", () => {
  const blob = new Blob([buildYDKText()], { type: "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = deckExportFilename();
  link.click();
  URL.revokeObjectURL(url);
});
$("copy-ydk-button").addEventListener("click", async () => {
  const box = $("ydk-box");
  const area = $("ydk-text");
  area.value = buildYDKText();
  box.hidden = false;
  try {
    await navigator.clipboard.writeText(area.value);
    $("ydk-status").textContent = "Deck copied as YDK text — paste it into YGO Omega (Import, then Clipboard YDK), or send it to a friend.";
  } catch {
    area.focus();
    area.select();
    $("ydk-status").textContent = "Copy did not work automatically — the deck text is selected, copy it yourself (long-press Copy).";
  }
});
$("paste-ydk-button").addEventListener("click", async () => {
  const box = $("ydk-box");
  const area = $("ydk-text");
  box.hidden = false;
  try {
    const text = await navigator.clipboard.readText();
    if (text && /#main|!side/.test(text)) {
      area.value = text;
      $("ydk-status").textContent = "Deck found on your clipboard — tap Load this deck.";
      return;
    }
  } catch { /* clipboard read blocked — the box below still works */ }
  area.focus();
  $("ydk-status").textContent = "Paste the YDK text you copied from YGO Omega into the box, then tap Load this deck.";
});
$("load-ydk-button").addEventListener("click", async () => {
  const parsed = parseYDK($("ydk-text").value);
  const total = parsed.main.length + parsed.extra.length + parsed.side.length;
  if (!total) {
    $("ydk-status").textContent = "No cards found in that text. Copy a deck from YGO Omega (Export, then Clipboard YDK) and paste it here.";
    return;
  }
  decks.main = parsed.main;
  decks.extra = parsed.extra;
  decks.side = parsed.side;
  activeDeck = "main";
  selectedCard = null;
  document.querySelectorAll(".deck-tab").forEach((tab) => {
    const active = tab.dataset.deck === activeDeck;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  });
  renderDeck();
  renderPreview();
  addMessage(`Pasted deck loaded: ${parsed.main.length} Main, ${parsed.extra.length} Extra, ${parsed.side.length} Side Deck entries. Looking up real card names…`, "mentor");
  const allIds = [...parsed.main, ...parsed.extra, ...parsed.side].map((c) => c.id);
  const found = await fetchCardsByIds(allIds);
  setDbStatus(found.length ? "ok" : "bad", found.length ? "YGOPRODeck — Connected." : "YGOPRODeck — unavailable right now.");
  renderDeck();
  renderPreview();
  $("ydk-status").textContent = `Deck loaded: ${parsed.main.length} Main, ${parsed.extra.length} Extra, ${parsed.side.length} Side.`;
  addMessage(`Card lookup finished: ${found.length} different cards matched real cards in YGOPRODeck (${allIds.length} cards in total, counting copies).${found.length < new Set(allIds).size ? " The rest stay as ID-only entries — no names were invented." : ""}`, "mentor");
});

/* ---------------- share a deck with a link (URL hash) ----------------
   Format: #deck=m=46986414x3,38033121;e=41721210x2;s=
   "x3" means 3 copies; no "x" means 1 copy. */
function encodeDeck() {
  const encodeSection = (cards) => {
    const counts = new Map();
    for (const c of cards) counts.set(String(c.id), (counts.get(String(c.id)) || 0) + 1);
    return [...counts.entries()].map(([id, n]) => (n > 1 ? `${id}x${n}` : id)).join(",");
  };
  const mainIds = new Set(decks.main.map((c) => String(c.id)));
  const roleCode = { starter: "s", extender: "x", interaction: "i" };
  const tagged = [...cardRoles.entries()]
    .filter(([id, role]) => mainIds.has(id) && roleCode[role])
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([id, role]) => `${id}:${roleCode[role]}`);
  const rolesPart = tagged.length ? `;r=${tagged.join(",")}` : "";
  return `m=${encodeSection(decks.main)};e=${encodeSection(decks.extra)};s=${encodeSection(decks.side)}${rolesPart}`;
}
function decodeDeckHash(hash) {
  const result = { main: [], extra: [], side: [], roles: {} };
  const body = hash.startsWith("#deck=") ? hash.slice(6) : hash;
  if (!body) return result;
  const keyMap = { m: "main", e: "extra", s: "side" };
  const roleFromCode = { s: "starter", x: "extender", i: "interaction" };
  for (const part of body.split(";")) {
    const eq = part.indexOf("=");
    const key = eq === -1 ? part : part.slice(0, eq);
    const value = eq === -1 ? undefined : part.slice(eq + 1);
    if (key === "r" && value) {
      for (const entry of value.split(",").filter(Boolean)) {
        const match = entry.match(/^(\d+):([sxi])$/);
        if (match) result.roles[match[1]] = roleFromCode[match[2]];
      }
      continue;
    }
    const section = keyMap[key];
    if (!section || value === undefined) continue;
    for (const entry of value.split(",").filter(Boolean)) {
      const match = entry.match(/^(\d+)(?:x(\d+))?$/);
      if (!match) continue;
      const copies = Math.min(Number(match[2] || 1), 3);
      for (let i = 0; i < copies; i++) result[section].push({ id: match[1], name: "" });
    }
  }
  return result;
}
function buildShareLink() {
  return `${location.origin}${location.pathname}#deck=${encodeDeck()}`;
}
async function loadDeckFromHash() {
  if (!location.hash.startsWith("#deck=")) return false;
  const parsed = decodeDeckHash(location.hash);
  const total = parsed.main.length + parsed.extra.length + parsed.side.length;
  if (!total) return false;
  applyRoleTags(parsed.roles);
  decks.main = parsed.main;
  decks.extra = parsed.extra;
  decks.side = parsed.side;
  activeDeck = "main";
  selectedCard = null;
  renderDeck();
  renderPreview();
  const allIds = [...parsed.main, ...parsed.extra, ...parsed.side].map((c) => c.id);
  const found = await fetchCardsByIds(allIds);
  renderDeck();
  renderPreview();
  setSearchStatus(`Loaded a shared deck: ${parsed.main.length} Main, ${parsed.extra.length} Extra, ${parsed.side.length} Side — ${found.length} different cards matched to real cards (${allIds.length} cards in total, counting copies).`);
  return true;
}
$("share-button").addEventListener("click", () => {
  const box = $("share-box");
  const input = $("share-link");
  input.value = buildShareLink();
  box.hidden = false;
  input.focus();
  input.select();
  $("share-status").textContent = "Anyone who opens this link loads your exact deck. Copy it and send it to a friend.";
});
$("copy-link-button").addEventListener("click", async () => {
  const input = $("share-link");
  try {
    await navigator.clipboard.writeText(input.value);
    $("share-status").textContent = "Link copied — send it to a friend.";
  } catch {
    input.focus();
    input.select();
    $("share-status").textContent = "Copy did not work automatically — the link is selected, copy it yourself (Ctrl+C / long-press Copy).";
  }
});

/* ---------------- sample decks (every card verified against YGOPRODeck) ----------------
   Each entry is [card ID, copies]. All cards are real, max 3 copies, Main 40,
   Extra max 15, and no card over its banlist limit (checked live before writing). */
function expandDeck(entries) {
  const out = [];
  for (const [id, copies] of entries) for (let i = 0; i < copies; i++) out.push({ id: String(id), name: "" });
  return out;
}
const SAMPLE_DECKS = {
  "dark-magician": {
    name: "Dark Magician",
    main: [[46986414,3],[38033121,2],[7084129,3],[71696014,2],[35191415,2],[30603688,2],[7198399,1],[20747792,1],[34318086,1],[71703785,2],[82627406,1],[2314238,1],[99789342,1],[47222536,3],[73616671,2],[63391643,1],[41735184,2],[23020408,2],[53129443,1],[83764719,1],[48680970,3],[7922915,3]],
    extra: [[41721210,2],[43892408,1],[96471335,2],[85551711,1],[2857636,1],[38342335,1]],
    side: [[10045474,2],[40605147,1],[14532163,1],[97268402,1]],
    // Preset tags: Magician's Rod and Dark Magical Circle search on
    // summon/activation (Starter); Apprentice Illusion Magician, Magician of
    // Dark Illusion and Monster Reborn extend plays (Extender); Dark Magic
    // Attack, Thousand Knives and Dark Hole remove opposing cards (Interaction).
    roles: { 7084129: "starter", 47222536: "starter", 30603688: "extender", 35191415: "extender", 83764719: "extender", 2314238: "interaction", 63391643: "interaction", 53129443: "interaction" },
  },
  "blue-eyes": {
    name: "Blue-Eyes White Dragon",
    main: [[89631139,3],[38517737,3],[8240199,3],[88241506,2],[71039903,3],[79814787,3],[45467446,2],[64202399,1],[38120068,3],[39701395,2],[48800175,2],[6853254,2],[87025064,2],[41620959,2],[50371210,1],[93437091,1],[62089826,2],[56920308,2],[10045474,1]],
    extra: [[59822133,2],[40908371,2],[2129638,2],[23995346,1],[63767246,1],[18963306,1],[24361622,1]],
    side: [[14558127,2],[27204311,1],[24299458,1],[54693926,1]],
    // Preset tags: Sage with Eyes of Blue, The Melody of Awakening Dragon,
    // Dragon Shrine and Bingo Machine, Go!!! search or set up the Graveyard
    // (Starter); Return of the Dragon Lords and Silver's Cry revive Dragons
    // (Extender); Dragon Spirit of White banishes a Spell/Trap on summon and
    // Infinite Impermanence negates a monster (Interaction).
    roles: { 8240199: "starter", 48800175: "starter", 41620959: "starter", 93437091: "starter", 6853254: "extender", 87025064: "extender", 45467446: "interaction", 10045474: "interaction" },
  },
  "red-eyes": {
    name: "Red-Eyes Black Dragon",
    main: [[74677422,3],[18491580,2],[58257569,2],[66574418,3],[93969023,2],[53485634,2],[88264978,1],[97268402,3],[14558127,2],[92353449,3],[6172122,3],[32566831,2],[1475311,1],[53129443,1],[83764719,1],[14532163,1],[5318639,1],[38120068,1],[44397496,3],[41420027,1],[40605147,2]],
    extra: [[44405066,2],[21140872,2],[30086349,2],[2857636,1],[38342335,1]],
    side: [[10045474,2],[24299458,1],[15693423,1],[54693926,1]],
    // Preset tags: The Black Stone of Legend, Red-Eyes Insight and Red-Eyes
    // Fusion start plays from the Deck (Starter); Monster Reborn, Red-Eyes
    // Spirit and Red-Eyes Darkness Metal Dragon revive or extend (Extender);
    // Effect Veiler, Ash Blossom, Solemn Judgment, Solemn Strike, Lightning
    // Storm, Mystical Space Typhoon and Dark Hole answer opposing cards
    // (Interaction).
    roles: { 66574418: "starter", 92353449: "starter", 6172122: "starter", 83764719: "extender", 44397496: "extender", 88264978: "extender", 97268402: "interaction", 14558127: "interaction", 41420027: "interaction", 40605147: "interaction", 14532163: "interaction", 5318639: "interaction", 53129443: "interaction" },
  },
};
async function loadSampleDeck(key) {
  const sample = SAMPLE_DECKS[key];
  if (!sample) return false;
  if ((decks.main.length || decks.extra.length || decks.side.length) && typeof confirm === "function") {
    if (!confirm(`Load the ${sample.name} sample deck? This replaces your current deck.`)) return false;
  }
  decks.main = expandDeck(sample.main);
  decks.extra = expandDeck(sample.extra);
  decks.side = expandDeck(sample.side);
  // Preset role tags for this sample; every other Main Deck card is Other.
  cardRoles = new Map();
  for (const [id, role] of Object.entries(sample.roles || {})) {
    if (CARD_ROLES.includes(role) && role !== "other") cardRoles.set(String(id), role);
  }
  saveRoles();
  activeDeck = "main";
  selectedCard = null;
  document.querySelectorAll(".deck-tab").forEach((tab) => {
    const active = tab.dataset.deck === "main";
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  });
  renderDeck();
  renderPreview();
  addMessage(`Loaded the ${sample.name} sample deck: ${decks.main.length} Main, ${decks.extra.length} Extra, ${decks.side.length} Side. Looking up the real cards…`, "mentor");
  const allIds = [...decks.main, ...decks.extra, ...decks.side].map((c) => c.id);
  const found = await fetchCardsByIds(allIds);
  renderDeck();
  renderPreview();
  const problems = checkDeckBanlist();
  addMessage(`Sample deck ready: ${found.length} different cards matched real cards in YGOPRODeck (${allIds.length} cards in total, counting copies).${problems.length ? ` Banlist warning: ${problems.map((p) => p.card.name).join(", ")} — see the warning above your deck.` : " No banlist warnings."}`, "mentor");
  return true;
}
document.querySelectorAll("[data-sample]").forEach((btn) => {
  btn.addEventListener("click", () => { loadSampleDeck(btn.dataset.sample); });
});

$("clear-deck").addEventListener("click", () => {
  if (!confirm("Clear all cards from Main, Extra, and Side Deck?")) return;
  decks.main = [];
  decks.extra = [];
  decks.side = [];
  selectedCard = null;
  renderDeck();
  renderPreview();
});
$("new-session").addEventListener("click", () => {
  $("chat").innerHTML = "";
  addMessage("New session started. Tell me the strategy you want to explore.");
});

updateFreedom();
renderDeck();

// Additional workspaces: all calculations here use only the currently loaded YDK IDs.
const workspaceTabs = document.querySelectorAll('.workspace-tab');
workspaceTabs.forEach((tab) => tab.addEventListener('click', () => {
  const target = tab.dataset.view;
  workspaceTabs.forEach((item) => item.classList.toggle('active', item === tab));
  ['builder', 'analytics', 'replay'].forEach((view) => {
    $(`view-${view}`).hidden = view !== target;
  });
  if (target === 'analytics') updateAnalytics();
}));

function combinations(n, r) {
  if (r < 0 || r > n) return 0;
  r = Math.min(r, n - r);
  let value = 1;
  for (let i = 1; i <= r; i++) value = value * (n - r + i) / i;
  return value;
}

/* Exact hypergeometric chance of opening at least 1 of k tagged copies
   in a 5-card hand from an n-card Main Deck. */
function openingAccess(n, k, handSize = 5) {
  if (!n || k <= 0) return 0;
  const hand = Math.min(handSize, n);
  if (k >= n) return 1;
  return 1 - combinations(n - k, hand) / combinations(n, hand);
}
function roleCounts() {
  const counts = { starter: 0, extender: 0, interaction: 0, other: 0 };
  const byId = new Map();
  for (const card of decks.main) {
    const role = roleFor(card.id);
    counts[role]++;
    const key = String(card.id);
    if (!byId.has(key)) byId.set(key, { id: key, role, copies: 0 });
    byId.get(key).copies++;
  }
  return { counts, byId };
}
function analyticsMetrics() {
  const n = decks.main.length;
  const { counts, byId } = roleCounts();
  const starters = [...byId.values()].filter((e) => e.role === "starter")
    .sort((a, b) => b.copies - a.copies || a.id.localeCompare(b.id));
  const key = starters[0] || null;
  return {
    mainSize: n,
    counts,
    starterAccess: counts.starter ? openingAccess(n, counts.starter) : null,
    extenderAccess: counts.extender ? openingAccess(n, counts.extender) : null,
    interactionAccess: counts.interaction ? openingAccess(n, counts.interaction) : null,
    noStarter: counts.starter ? 1 - openingAccess(n, counts.starter) : null,
    interactionDensity: n && counts.interaction ? counts.interaction / n : null,
    keyStarter: key ? {
      id: key.id,
      name: cardDisplayName({ id: key.id }),
      copies: key.copies,
      access: openingAccess(n, key.copies),
      shareOfStarters: counts.starter ? key.copies / counts.starter : null,
    } : null,
  };
}
function setRoleMetric(valueId, detailId, value, detail) {
  const valueEl = $(valueId);
  const detailEl = $(detailId);
  if (valueEl) valueEl.textContent = value;
  if (detailEl) detailEl.textContent = detail;
}
function updateRoleAnalytics() {
  const m = analyticsMetrics();
  const n = m.mainSize;
  const pct = (v) => `${(v * 100).toFixed(2)}%`;
  if (!n) {
    const prompt = "Load a Main Deck, then tag its cards in Deck Builder.";
    setRoleMetric("analytics-starter", "analytics-starter-detail", "—", prompt);
    setRoleMetric("analytics-extender", "analytics-extender-detail", "—", prompt);
    setRoleMetric("analytics-interaction", "analytics-interaction-detail", "—", prompt);
    setRoleMetric("analytics-dead", "analytics-dead-detail", "—", prompt);
    setRoleMetric("analytics-interaction-density", "analytics-interaction-density-detail", "—", prompt);
    setRoleMetric("analytics-key-card", "analytics-key-card-detail", "—", "No Starter tagged yet. Load a Main Deck and tag a card as Starter in Deck Builder.");
    return;
  }
  const hand = Math.min(5, n);
  const roleLine = (role, access) => access === null
    ? ["—", `No ${ROLE_LABELS[role]} tagged yet. Tag Main Deck cards as ${ROLE_LABELS[role]} in Deck Builder.`]
    : [pct(access), `${m.counts[role]} ${ROLE_LABELS[role]} cop${m.counts[role] === 1 ? "y" : "ies"} in ${n} Main Deck cards, ${hand}-card opening hand.`];
  setRoleMetric("analytics-starter", "analytics-starter-detail", ...roleLine("starter", m.starterAccess));
  setRoleMetric("analytics-extender", "analytics-extender-detail", ...roleLine("extender", m.extenderAccess));
  setRoleMetric("analytics-interaction", "analytics-interaction-detail", ...roleLine("interaction", m.interactionAccess));
  if (m.noStarter === null) {
    setRoleMetric("analytics-dead", "analytics-dead-detail", "—", "No Starter tagged yet. Tag Main Deck cards as Starter in Deck Builder.");
  } else {
    setRoleMetric("analytics-dead", "analytics-dead-detail", pct(m.noStarter),
      `${n - m.counts.starter} of ${n} Main Deck cards are not tagged Starter, ${hand}-card opening hand.`);
  }
  if (m.interactionDensity === null) {
    setRoleMetric("analytics-interaction-density", "analytics-interaction-density-detail", "—", "No Interaction tagged yet. Tag Main Deck cards as Interaction in Deck Builder.");
  } else {
    setRoleMetric("analytics-interaction-density", "analytics-interaction-density-detail", pct(m.interactionDensity),
      `${m.counts.interaction} Interaction cop${m.counts.interaction === 1 ? "y" : "ies"} divided by ${n} Main Deck cards.`);
  }
  if (!m.keyStarter) {
    setRoleMetric("analytics-key-card", "analytics-key-card-detail", "—", "No Starter tagged yet. Tag a Main Deck card as Starter in Deck Builder.");
  } else {
    setRoleMetric("analytics-key-card", "analytics-key-card-detail", pct(m.keyStarter.access),
      `${m.keyStarter.name}: ${m.keyStarter.copies} cop${m.keyStarter.copies === 1 ? "y" : "ies"}, ${pct(m.keyStarter.shareOfStarters)} of your ${m.counts.starter} Starter copies. The percentage shown is the chance of opening at least 1 copy.`);
  }
}

function updateAnalytics() {
  updateRoleAnalytics();
  const main = decks.main;
  const total = main.length + decks.extra.length + decks.side.length;
  $('analytics-main').textContent = main.length;
  $('analytics-extra').textContent = decks.extra.length;
  $('analytics-side').textContent = decks.side.length;
  $('analytics-unique').textContent = new Set(main.map((card) => card.id)).size;
  const select = $('prob-card');
  const previous = select.value;
  const counts = new Map();
  main.forEach((card) => counts.set(card.id, (counts.get(card.id) || 0) + 1));
  select.replaceChildren();
  if (!counts.size) {
    const option = document.createElement('option'); option.value = ''; option.textContent = 'Load a deck first'; select.append(option);
    $('prob-result').textContent = 'Not calculated';
    $('prob-detail').textContent = 'Import a YDK file to calculate opening access.';
  } else {
    [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0])).forEach(([id, copies]) => {
      const option = document.createElement('option'); option.value = id;
      const name = (cardCache.get(String(id)) || {}).name;
      option.textContent = name ? `${name} · ${copies} ${copies === 1 ? 'copy' : 'copies'}` : `ID ${id} · ${copies} ${copies === 1 ? 'copy' : 'copies'}`;
      select.append(option);
    });
    select.value = counts.has(previous) ? previous : select.options[0].value;
    calculateOpeningAccess();
  }
  const max = total || 1;
  [['main', decks.main.length], ['extra', decks.extra.length], ['side', decks.side.length]].forEach(([key, count]) => {
    const pct = total ? count / total * 100 : 0;
    $(`${key}-bar`).style.width = `${pct}%`;
    $(`${key}-percent`).textContent = `${pct.toFixed(1)}%`;
  });
  $('composition-note').textContent = total ? `${total} total entries across all sections. Percentages describe the imported file, not deck quality or legality.` : 'Import a YDK file or add cards to see deck composition.';
}

function calculateOpeningAccess() {
  const id = $('prob-card').value;
  const n = decks.main.length;
  const k = decks.main.filter((card) => card.id === id).length;
  if (!id || !n) return;
  const hand = Math.min(5, n);
  const probability = openingAccess(n, k);
  $('prob-result').textContent = `${(probability * 100).toFixed(2)}%`;
  const name = (cardCache.get(String(id)) || {}).name;
  $('prob-detail').textContent = `At least 1 of ${k} copies${name ? ` of ${name}` : ""} in a ${hand}-card opening hand from ${n} Main Deck cards.`;
}
$('prob-card').addEventListener('change', calculateOpeningAccess);


// Refresh the dashboard whenever deck contents change.
const originalRenderDeck = renderDeck;
renderDeck = function () { originalRenderDeck(); updateAnalytics(); };
updateAnalytics();

// Opening the page: a shared deck link (#deck=...) wins; otherwise the
// deck saved in this browser is restored.
loadInitialDeck();

/* ---------------- Replay Reader (YGO Omega replay codes) ----------------
   A replay code is base64 text. Decoded, it is raw DEFLATE data; inflated,
   it is a BSON document holding GameSettings, the players, the deck that
   was shared with the replay, and GameMessages: the duel as a list of
   binary game messages. The timeline below is read straight from those
   messages. Card passcodes are named through the same YGOPRODeck lookup
   the deck builder uses. A passcode of 0 means the card was face-down or
   hidden at that point, so it is shown that way and never guessed. */
function replayBase64ToBytes(text) {
  const clean = String(text || "").replace(/\s+/g, "");
  if (!clean || !/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) throw new Error("not-base64");
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
async function replayInflate(bytes) {
  if (typeof DecompressionStream === "undefined") throw new Error("no-decompression");
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
/* Minimal BSON reader: documents, arrays, strings, binary, booleans,
   null, int32, int64 and double — the types replay documents use. */
function parseBSON(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  function readCString(offset) {
    let end = offset;
    while (end < bytes.length && bytes[end] !== 0) end++;
    return [decoder.decode(bytes.subarray(offset, end)), end + 1];
  }
  function readValue(type, offset) {
    switch (type) {
      case 0x01: return [view.getFloat64(offset, true), offset + 8];
      case 0x02: {
        const length = view.getInt32(offset, true);
        return [decoder.decode(bytes.subarray(offset + 4, offset + 4 + length - 1)), offset + 4 + length];
      }
      case 0x03: case 0x04: {
        const [doc, next] = readDocument(offset);
        if (type === 0x04) return [Object.keys(doc).sort((a, b) => a - b).map((key) => doc[key]), next];
        return [doc, next];
      }
      case 0x05: {
        const length = view.getInt32(offset, true);
        return [bytes.subarray(offset + 5, offset + 5 + length), offset + 5 + length];
      }
      case 0x07: return [bytes.subarray(offset, offset + 12), offset + 12];
      case 0x08: return [bytes[offset] !== 0, offset + 1];
      case 0x09: case 0x11: case 0x12:
        return [Number(view.getBigInt64(offset, true)), offset + 8];
      case 0x0A: return [null, offset];
      case 0x10: return [view.getInt32(offset, true), offset + 4];
      default: throw new Error(`unsupported-bson-type-${type}`);
    }
  }
  function readDocument(offset) {
    const length = view.getInt32(offset, true);
    const end = offset + length;
    const doc = {};
    let cursor = offset + 4;
    while (cursor < end - 1) {
      const type = bytes[cursor];
      const [name, afterName] = readCString(cursor + 1);
      const [value, next] = readValue(type, afterName);
      doc[name] = value;
      cursor = next;
    }
    return [doc, end];
  }
  return readDocument(0)[0];
}
async function decodeReplayCode(text) {
  const bytes = replayBase64ToBytes(text);
  const inflated = await replayInflate(bytes);
  const doc = parseBSON(inflated);
  if (!doc || !Array.isArray(doc.GameMessages)) throw new Error("not-a-replay");
  return doc;
}
/* The shared deck travels as its own base64 + raw DEFLATE block: two count
   bytes (Main+Extra together, then Side), then one 4-byte passcode per card. */
async function decodeReplayDeck(text) {
  if (!text || typeof text !== "string") return null;
  try {
    const bytes = await replayInflate(replayBase64ToBytes(text));
    if (bytes.length < 6) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const mainExtra = bytes[0];
    const side = bytes[1];
    const codes = [];
    for (let i = 0; i < mainExtra + side; i++) {
      const offset = 2 + i * 4;
      if (offset + 4 > bytes.length) break;
      codes.push(view.getUint32(offset, true));
    }
    return { mainExtra, side, codes };
  } catch { return null; }
}
const REPLAY_PHASES = { 1: "Draw Phase", 2: "Standby Phase", 4: "Main Phase 1", 8: "Battle Phase", 256: "Main Phase 2", 512: "End Phase" };
const REPLAY_LOCATIONS = { 1: "Deck", 2: "hand", 4: "Monster Zone", 8: "Spell & Trap Zone", 16: "Graveyard", 32: "banished", 64: "Extra Deck" };
function replayCardName(code) {
  if (!code) return "a face-down card";
  const known = cardCache.get(String(code));
  return known && known.name ? known.name : `card ${code}`;
}
function replayPlayerLabel(player) { return `Player ${player}`; }
/* Turn the binary game messages into readable timeline events. Only
   message types verified against a real replay are translated; the rest
   (field snapshots, selection prompts, shuffles) are skipped. */
function buildReplayTimeline(doc) {
  const messages = doc.GameMessages || [];
  const startLP = (doc.GameSettings && doc.GameSettings.StartLP) || 8000;
  const lp = [startLP, startLP];
  const events = [];
  let turn = 0;
  let winner = null;
  const u32 = (msg, offset) => (msg[offset] | (msg[offset + 1] << 8) | (msg[offset + 2] << 16) | (msg[offset + 3] << 24)) >>> 0;
  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    if (!msg || !msg.length) continue;
    const type = msg[0];
    if (type === 40) { // new turn
      turn++;
      events.push({ kind: "turn", turn, player: msg[1], text: `Turn ${turn} — ${replayPlayerLabel(msg[1])}` });
    } else if (type === 41) { // new phase
      const phase = REPLAY_PHASES[msg[1] | (msg[2] << 8)];
      if (phase && turn) events.push({ kind: "phase", turn, text: phase });
    } else if (type === 90 && msg.length >= 7) { // draw: player, count, passcodes
      const count = msg[2];
      const names = [];
      for (let c = 0; c < count; c++) {
        const code = u32(msg, 3 + c * 4);
        names.push(code ? replayCardName(code) : "a face-down card");
      }
      if (turn) events.push({ kind: "draw", turn, player: msg[1], text: `${replayPlayerLabel(msg[1])} drew ${names.join(", ")}.` });
    } else if (type === 54 && msg.length >= 9) { // set a card
      events.push({ kind: "set", turn, player: msg[5], text: `${replayPlayerLabel(msg[5])} Set a face-down card.` });
    } else if ((type === 60 || type === 62) && msg.length >= 9) { // summoning
      const code = u32(msg, 1);
      events.push({ kind: "summon", turn, player: msg[5], code, text: `${replayPlayerLabel(msg[5])} Summoned ${replayCardName(code)}.` });
    } else if (type === 70 && msg.length >= 10) { // chaining / activation
      const code = u32(msg, 1);
      const link = msg[msg.length - 1];
      events.push({ kind: "activation", turn, player: msg[5], code, text: `${replayPlayerLabel(msg[5])} activated ${replayCardName(code)}${link > 1 ? ` (Chain Link ${link})` : ""}.` });
    } else if (type === 50 && msg.length >= 13) { // card moved between locations
      const code = u32(msg, 1);
      const fromPlayer = msg[5], from = msg[6], to = msg[10];
      if (code && (to === 16 || to === 32) && (from === 4 || from === 8 || from === 2)) {
        const where = to === 16 ? "sent to the Graveyard" : "banished";
        events.push({ kind: "move", turn, player: fromPlayer, code, text: `${replayCardName(code)} was ${where}.` });
      }
    } else if (type === 110 && msg.length >= 9) { // attack declared
      const attacker = msg[1];
      const direct = msg[6] === 0;
      let atkText = "";
      for (let j = i + 1; j < Math.min(i + 7, messages.length); j++) {
        const next = messages[j];
        if (next && next[0] === 111 && next.length >= 13) {
          const atk = u32(next, 5);
          if (atk) atkText = ` (${atk} ATK)`;
          break;
        }
      }
      events.push({ kind: "attack", turn, player: attacker, text: `${replayPlayerLabel(attacker)} declared an attack${atkText}${direct ? " directly" : ""}.` });
    } else if (type === 91 && msg.length >= 6) { // damage
      const player = msg[1];
      const amount = u32(msg, 2);
      lp[player] = Math.max(0, (lp[player] ?? startLP) - amount);
      events.push({ kind: "damage", turn, player, amount, text: `${replayPlayerLabel(player)} took ${amount} damage. LP: ${lp[0]} / ${lp[1]}.` });
    } else if (type === 100 && msg.length >= 6) { // LP paid as a cost
      const player = msg[1];
      const amount = u32(msg, 2);
      lp[player] = Math.max(0, (lp[player] ?? startLP) - amount);
      events.push({ kind: "damage", turn, player, amount, text: `${replayPlayerLabel(player)} paid ${amount} LP. LP: ${lp[0]} / ${lp[1]}.` });
    } else if (type === 5 && msg.length >= 3) { // win
      winner = msg[1];
      events.push({ kind: "win", turn, player: winner, text: `${replayPlayerLabel(winner)} won the duel in ${turn} turns. Final LP: ${lp[0]} / ${lp[1]}.` });
    }
  }
  return { events, turns: turn, winner, lp };
}
function replayCodesIn(doc) {
  const codes = new Set();
  const u32 = (msg, offset) => (msg[offset] | (msg[offset + 1] << 8) | (msg[offset + 2] << 16) | (msg[offset + 3] << 24)) >>> 0;
  for (const msg of doc.GameMessages || []) {
    if (!msg || !msg.length) continue;
    if ((msg[0] === 50 || msg[0] === 60 || msg[0] === 62 || msg[0] === 70) && msg.length >= 5) {
      const code = u32(msg, 1);
      if (code) codes.add(String(code));
    } else if (msg[0] === 90) {
      for (let c = 0; c < (msg[2] || 0); c++) {
        const code = u32(msg, 3 + c * 4);
        if (code) codes.add(String(code));
      }
    }
  }
  return [...codes];
}
async function readReplayFromBox() {
  const status = $("replay-status");
  const summary = $("replay-summary");
  const list = $("replay-timeline");
  const text = $("replay-code").value;
  if (!text.trim()) {
    status.textContent = "Paste a replay code first — in YGO Omega, open the replay and copy its code.";
    return;
  }
  status.textContent = "Reading the replay…";
  summary.hidden = true;
  list.replaceChildren();
  try {
    const doc = await decodeReplayCode(text);
    const deck = await decodeReplayDeck(doc.Deck0);
    const codes = replayCodesIn(doc);
    if (deck) for (const code of deck.codes) if (code) codes.push(String(code));
    await fetchCardsByIds(codes);
    const { events, turns, winner } = buildReplayTimeline(doc);
    const deckText = deck
      ? ` Shared deck in the replay: ${deck.mainExtra} Main + Extra Deck cards and ${deck.side} Side Deck cards.`
      : " No shared deck was included with this replay.";
    summary.innerHTML = "";
    const strong = document.createElement("strong");
    strong.textContent = winner === null ? `${turns} turns read.` : `${replayPlayerLabel(winner)} won in ${turns} turns.`;
    summary.append(strong, document.createTextNode(`${deckText} ${events.length} timeline events from ${doc.GameMessages.length} game messages.`));
    summary.hidden = false;
    for (const event of events) {
      const item = document.createElement("li");
      item.className = `replay-${event.kind}`;
      item.textContent = event.text;
      list.append(item);
    }
    status.textContent = "Replay read. Card names come from the YGOPRODeck database; face-down cards stay face-down until the replay reveals them.";
  } catch (error) {
    status.textContent = error && error.message === "no-decompression"
      ? "This browser cannot unpack replay codes. Try a current version of Chrome, Edge, Firefox or Safari."
      : "That code could not be read as an Omega replay. Check that the whole code was copied, with nothing cut off at the start or end.";
  }
}
if ($("read-replay-button")) $("read-replay-button").addEventListener("click", readReplayFromBox);
if ($("clear-replay-button")) $("clear-replay-button").addEventListener("click", () => {
  $("replay-code").value = "";
  $("replay-summary").hidden = true;
  $("replay-timeline").replaceChildren();
  $("replay-status").textContent = "In YGO Omega, open the replay and copy its code, then paste it here.";
});

// Test hooks (used by the local test script only).
if (typeof window !== "undefined") {
  window.DuelMentorTest = { decks, cardCache, banStatus, banLabelFor, checkDeckBanlist, encodeDeck, decodeDeckHash, buildShareLink, expandDeck, SAMPLE_DECKS, loadSampleDeck, loadDeckFromHash, parseYDK, buildYDKText, deckExportFilename, normalizeCard, fetchCardsByIds, searchCards, currentFilters, cardPrice, formatPrice, deckPriceTotal, updateDeckPrice, saveDeck, restoreSavedDeck, loadInitialDeck, DECK_SAVE_KEY, renderDeck, cardRoles, roleFor, setCardRole, saveRoles, applyRoleTags, ROLE_SAVE_KEY, openingAccess, analyticsMetrics, updateRoleAnalytics, updateAnalytics, parseBSON, decodeReplayCode, decodeReplayDeck, buildReplayTimeline, replayCodesIn };
}
