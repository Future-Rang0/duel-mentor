const decks = { main: [], extra: [], side: [] };
let activeDeck = "main";
let selectedCard = null;

const $ = (id) => document.getElementById(id);
const freedom = $("freedom");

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
  speaker.innerHTML = who === "user" ? "DUELIST <small>JUST NOW</small>" : "DUEL MENTOR <small>DEMO</small>";
  const paragraph = document.createElement("p");
  paragraph.textContent = text;
  body.append(speaker, paragraph);
  row.append(avatar, body);
  $("chat").append(row);
  $("chat").scrollTop = $("chat").scrollHeight;
}

function demoReply(prompt) {
  const freedomLabel = $("freedom-value").textContent.toLowerCase();
  return `I’d start by translating “${prompt}” into a win condition, then identify the cards and engines that support it. With the freedom setting at ${freedomLabel}, I would compare direct strategy cards with cross-archetype options, check their current TCG/OCG status, and explain the trade-offs before adding anything. This prototype is not connected to a live card database or AI yet, so I won't invent a list of card effects.`;
}

function submitPrompt(prompt) {
  const clean = prompt.trim();
  if (!clean) return;
  addMessage(clean, "user");
  $("user-input").value = "";
  window.setTimeout(() => addMessage(demoReply(clean)), 350);
}

$("chat-form").addEventListener("submit", (event) => {
  event.preventDefault();
  submitPrompt($("user-input").value);
});
document.querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => submitPrompt(chip.dataset.prompt));
});

function updateCounts() {
  for (const type of ["main", "extra", "side"]) {
    const count = decks[type].length;
    $(`${type}-count`).textContent = count;
    $(`${type}-tab-count`).textContent = count;
  }
  const total = Object.values(decks).reduce((sum, cards) => sum + cards.length, 0);
  $("deck-footer-text").textContent = `${total} card${total === 1 ? "" : "s"} in deck`;
}

function renderDeck() {
  const list = $("card-list");
  list.replaceChildren();
  const cards = decks[activeDeck];
  $("deck-empty").hidden = cards.length > 0;
  cards.forEach((card, index) => {
    const item = document.createElement("li");
    item.className = `card-row${selectedCard === card ? " selected" : ""}`;
    const number = document.createElement("span");
    number.className = "card-number";
    number.textContent = String(index + 1).padStart(2, "0");
    const name = document.createElement("span");
    name.className = "card-name";
    name.textContent = card.name || `Card ID ${card.id}`;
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

function renderPreview() {
  const preview = $("card-preview");
  if (!selectedCard) {
    preview.innerHTML = '<div class="card-orbit">✧</div><span>AWAITING A CARD</span><p>Select a card in your deck to inspect it.</p>';
    $("mentor-note").textContent = "Card explanations and strategic reasoning will appear here when the card database is connected.";
    return;
  }
  preview.innerHTML = "";
  const icon = document.createElement("div");
  icon.className = "card-orbit";
  icon.textContent = "◇";
  const title = document.createElement("strong");
  title.textContent = selectedCard.name || `Card ID ${selectedCard.id}`;
  const id = document.createElement("span");
  id.textContent = `CARD ID ${selectedCard.id}`;
  preview.append(icon, title, id);
  $("mentor-note").textContent = "The card's official text, rulings, formats, and strategic role will appear here after the card database is connected.";
}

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
    addMessage(`Imported ${file.name}: ${parsed.main.length} Main, ${parsed.extra.length} Extra, ${parsed.side.length} Side Deck entries. Card names and effects need a card database lookup.`, "mentor");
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
    [...counts.entries()].sort((a,b) => a[0].localeCompare(b[0])).forEach(([id, copies]) => {
      const option = document.createElement('option'); option.value = id; option.textContent = `ID ${id} · ${copies} ${copies === 1 ? 'copy' : 'copies'}`; select.append(option);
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
  $('prob-detail').textContent = `At least 1 of ${k} copies in a ${hand}-card opening hand from ${n} Main Deck cards.`;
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
  $('whatif-result').innerHTML = `<strong>Scenario only · actual deck unchanged</strong><br>Card ID ${id}: ${before} → ${after} copies<br>Main Deck size: ${decks.main.length} → ${sizeAfter} cards<br><br>${adding ? 'One hypothetical copy is added.' : 'One hypothetical copy is removed.'} This comparison does not assess legality, card limits, synergy, or strategic value.`;
});

// Refresh the dashboard whenever deck contents change.
const originalRenderDeck = renderDeck;
renderDeck = function () { originalRenderDeck(); updateAnalytics(); };
updateAnalytics();
