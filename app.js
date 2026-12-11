/* Duel Mentor — free, client-side only.
   Card data: YGOPRODeck API, no key, no server, no cost.
     Search:  https://db.ygoprodeck.com/api/v7/cardinfo.php?fname=<name>&num=20&offset=0
     By ID:   https://db.ygoprodeck.com/api/v7/cardinfo.php?id=<id>[,<id>...]
     By name: https://db.ygoprodeck.com/api/v7/cardinfo.php?name=<exact name>
     Images:  card_images[].image_url / image_url_small from the same response
              (https://images.ygoprodeck.com/images/cards/<id>.jpg)
   Mentor: local rule-based logic only. No AI API is called.
   Cache: localStorage, so repeat searches / imports cost nothing extra. */
const YGO_API = "https://db.ygoprodeck.com/api/v7/cardinfo.php";
const CARD_CACHE_KEY = "duel-mentor-card-cache-v1";
const SEARCH_CACHE_KEY = "duel-mentor-search-cache-v1";

const decks = { main: [], extra: [], side: [] };
let activeDeck = "main";
let selectedCard = null; // full card object when known, else { id, name }

const $ = (id) => document.getElementById(id);
const freedom = $("freedom");

/* ---------------- free card cache (localStorage) ---------------- */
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
    image: img.image_url || `https://images.ygoprodeck.com/images/cards/${raw.id}.jpg`,
    image_small: img.image_url_small || `https://images.ygoprodeck.com/images/cards_small/${raw.id}.jpg`,
  };
}
function cacheCards(cards) {
  let changed = false;
  for (const c of cards) if (!cardCache.has(c.id)) { cardCache.set(c.id, c); changed = true; }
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
async function searchCards(query) {
  const key = query.trim().toLowerCase();
  if (searchCache.has(key)) {
    const ids = searchCache.get(key);
    const cards = ids.map((id) => cardCache.get(String(id))).filter(Boolean);
    if (cards.length === ids.length) return cards;
  }
  const cards = await fetchCardInfo(`${YGO_API}?fname=${encodeURIComponent(query.trim())}&num=20&offset=0`);
  searchCache.set(key, cards.map((c) => c.id));
  saveCaches();
  return cards;
}
async function fetchCardsByIds(ids) {
  const unique = [...new Set(ids.map(String))].filter((id) => /^\d+$/.test(id));
  const missing = unique.filter((id) => !cardCache.has(id));
  for (let i = 0; i < missing.length; i += 20) {
    const chunk = missing.slice(i, i + 20);
    try { await fetchCardInfo(`${YGO_API}?id=${chunk.join(",")}`); }
    catch { /* keep IDs without names; deck still works by ID */ }
  }
  return unique.map((id) => cardCache.get(id)).filter(Boolean);
}
function setDbStatus(state, text) {
  const dot = $("database-dot");
  const label = $("database-status-text");
  if (dot) dot.className = `database-dot${state === "ok" ? " ok" : state === "bad" ? " bad" : ""}`;
  if (label) label.textContent = text;
}

/* ---------------- mentor (local, rule-based — no AI) ---------------- */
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
  speaker.innerHTML = who === "user" ? "DUELIST <small>JUST NOW</small>" : "DUEL MENTOR <small>LOCAL</small>";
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
  return `Local mentor note on “${prompt}”: ${notes.join(" ")} This is rule-based logic from your deck and real card data — not live AI.`;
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
    const id = document.createElement("span");
    id.className = "card-id";
    id.textContent = card.id;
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
    item.append(number, name, id, remove);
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
  parts.push("Local rule-based note — not live AI.");
  return parts.join(" ");
}
function renderPreview() {
  const preview = $("card-preview");
  const addRow = $("ygo-add-row");
  if (!selectedCard) {
    preview.innerHTML = '<div class="card-orbit">✧</div><span>AWAITING A CARD</span><p>Search for a card above, or select a card in your deck to inspect it.</p>';
    addRow.hidden = true;
    $("mentor-note").textContent = "Search for a real card to see its official text and a local, rule-based note on it.";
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
  const text = document.createElement("div");
  text.className = "ygo-card-text";
  const typeEl = document.createElement("span");
  typeEl.className = "ygo-type"; typeEl.textContent = card.type;
  text.append(typeEl, document.createTextNode(card.desc));
  frame.append(nameEl, img, stats, text);
  preview.append(frame);
  addRow.hidden = false;
  $("mentor-note").textContent = mentorNoteFor(card);
}

/* ---------------- card search (YGOPRODeck, free) ---------------- */
function setSearchStatus(text, isError = false) {
  const el = $("card-search-status");
  el.textContent = text;
  el.classList.toggle("error", isError);
}
$("card-search-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const query = $("card-search-input").value.trim();
  if (query.length < 2) { setSearchStatus("Type at least 2 characters to search.", true); return; }
  const resultsEl = $("card-search-results");
  resultsEl.replaceChildren();
  setSearchStatus(`Searching YGOPRODeck for “${query}”…`);
  try {
    const cards = await searchCards(query);
    setDbStatus("ok", "YGOPRODeck — free, no key. Connected.");
    if (!cards.length) {
      setSearchStatus(`No cards found for “${query}”. Check the spelling and try again.`, true);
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
    setDbStatus(found.length ? "ok" : "bad", found.length ? "YGOPRODeck — free, no key. Connected." : "YGOPRODeck — unavailable right now.");
    renderDeck();
    renderPreview();
    addMessage(`Card lookup finished: ${found.length} of ${allIds.length} IDs matched real cards in YGOPRODeck.${found.length < allIds.length ? " The rest stay as ID-only entries — no names were invented." : ""}`, "mentor");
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

$("export-button").addEventListener("click", () => {
  const lines = ["#created by Duel Mentor", "#main"];
  decks.main.forEach((card) => lines.push(card.id));
  lines.push("#extra");
  decks.extra.forEach((card) => lines.push(card.id));
  lines.push("!side");
  decks.side.forEach((card) => lines.push(card.id));
  const blob = new Blob([lines.join("\n") + "\n"], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "duel-mentor-deck.ydk";
  link.click();
  URL.revokeObjectURL(url);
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
  ['builder', 'analytics', 'combo', 'whatif'].forEach((view) => {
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

function updateAnalytics() {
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
  const probability = 1 - combinations(n - k, hand) / combinations(n, hand);
  $('prob-result').textContent = `${(probability * 100).toFixed(2)}%`;
  const name = (cardCache.get(String(id)) || {}).name;
  $('prob-detail').textContent = `At least 1 of ${k} copies${name ? ` of ${name}` : ""} in a ${hand}-card opening hand from ${n} Main Deck cards.`;
}
$('prob-card').addEventListener('change', calculateOpeningAccess);

$('save-combo').addEventListener('click', () => {
  const cards = $('combo-cards').value.trim();
  const goal = $('combo-goal').value.trim();
  const interruption = $('combo-interrupt').value.trim();
  if (!cards && !goal) { $('combo-cards').focus(); return; }
  $('combo-report-title').textContent = goal || 'Untitled combo line';
  $('combo-report-text').textContent = `Starting cards / conditions: ${cards || 'Not specified.'} Possible interruption: ${interruption || 'Not specified.'}`;
});

$('run-whatif').addEventListener('click', () => {
  const id = $('whatif-id').value.trim();
  if (!/^\d+$/.test(id)) { $('whatif-result').textContent = 'Enter a numeric card ID. No changes have been made.'; return; }
  const before = decks.main.filter((card) => card.id === id).length;
  const adding = $('whatif-action').value === 'add';
  if (!adding && before === 0) { $('whatif-result').textContent = `Card ID ${id} is not present in the current Main Deck, so one copy cannot be removed.`; return; }
  const after = before + (adding ? 1 : -1);
  const sizeAfter = decks.main.length + (adding ? 1 : -1);
  const name = (cardCache.get(String(id)) || {}).name;
  $('whatif-result').innerHTML = `<strong>Scenario only · actual deck unchanged</strong><br>${name ? `${name} (ID ${id})` : `Card ID ${id}`}: ${before} → ${after} copies<br>Main Deck size: ${decks.main.length} → ${sizeAfter} cards<br><br>${adding ? 'One hypothetical copy is added.' : 'One hypothetical copy is removed.'} This comparison does not assess legality, card limits, synergy, or strategic value.`;
});

// Refresh the dashboard whenever deck contents change.
const originalRenderDeck = renderDeck;
renderDeck = function () { originalRenderDeck(); updateAnalytics(); };
updateAnalytics();
