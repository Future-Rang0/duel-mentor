# Duel Mentor | Cross-platform website

Duel Mentor is a **website**, not a platform-specific Android or iOS application. The same site is intended to run in a modern browser on:

- Windows
- Linux
- macOS
- Android
- iOS / iPadOS

## Open the prototype

1. Download and extract this ZIP.
2. Open `index.html` in a modern browser.

This is a static front-end site. It requires no Node.js, npm, build step, or API key. Some mobile browsers restrict local-file features; when hosted, the site is served from a normal HTTPS website address.

## What changed in this version

**Yu-Gi-Oh! redesign.** The generic dark/purple AI-tool look is gone. The site now looks like a duel table: dark green-black felt with a CSS-only woven texture, deep duelist blue panels, gold hairlines and serif (Cinzel) display headings, and real Yu-Gi-Oh! card frames — brown for Normal Monsters, orange for Effect Monsters, violet for Fusion, white for Synchro, black for Xyz, blue for Link, green for Spells, pink for Traps.

**Real card database.** Card search, preview and deck building now use the YGOPRODeck API, called straight from the browser. See "How the card database works" below.

**Real deck rules when adding cards.** Max 3 copies of a card across all sections, Main Deck max 60, Extra Deck max 15, Side Deck max 15. Extra Deck monsters can only go in the Extra Deck; other cards cannot.

**Banlist check.** Card Preview and deck lists now show the banlist status from the YGOPRODeck data for each card: Banned, Limited (max 1 copy), or Semi-Limited (max 2 copies). Cards with no banlist entry are Unlimited and show nothing. If a deck holds a banned card or more copies than allowed, a warning appears above the deck list naming each problem card and what to change.

**Share a deck with a link.** The Share deck button makes a link for the current deck — Main, Extra and Side card IDs are carried in the link itself (`#deck=...`), so opening the link loads that exact deck. The Copy link button copies the link for sending. No account or sign-in is needed.

**Card prices and deck total.** Card Preview and deck lists show each card's price, and the deck panel shows a deck total for Main, Extra and Side together, counting copies. Prices come from TCGplayer via YGOPRODeck (`card_prices` in the API response, `tcgplayer_price`, in USD). A card with no price data, or a price of `0.00`, shows no price and is left out of the total; the total line says how many cards had no price.

**Deck saved in this browser.** The current deck is saved automatically in the browser whenever it changes — adding or removing cards, loading a sample deck, importing a `.ydk` file, clearing the deck, or opening a share link all update the saved deck. Opening the page again restores it. A `#deck=...` share link in the address takes priority over the saved deck. The saved deck uses the same Main / Extra / Side card-ID encoding as the share link, stored in `localStorage` under `duel-mentor-saved-deck-v1`.

**Search filters.** Card search can combine a name with filters, or search by filters alone: type (Normal Monster, Effect Monster, Ritual Monster, Fusion Monster, Synchro Monster, Xyz Monster, Link Monster, Pendulum Effect Monster, Spell Card, Trap Card), attribute (DARK, LIGHT, EARTH, WATER, FIRE, WIND, DIVINE), and archetype (typed in, for example `Dark Magician`). Each dropdown defaults to Any, and the Clear filters button resets all three.

**Role tags and Analytics.** Each Main Deck card row has a role selector: Starter, Extender, Interaction, or Other (the default). Tagging is per card, so every copy of a tagged card counts. Tags are saved in this browser alongside the saved deck (`localStorage` under `duel-mentor-card-roles-v1`), restored on the next visit, and included in share links when present; older share links without tags still load. The three sample decks load with preset tags on cards whose role is clear from their card text; every other sample card is Other, and any tag can be changed. Analytics calculates, from your Main Deck and tags: Starter access, Extender access, and Interaction access (chance of opening at least 1 tagged copy in a random 5-card hand, exact hypergeometric calculation), no-starter opening (dead-hand risk, defined on the page as opening no Starter), interaction density (Interaction copies divided by Main Deck size), and your key Starter (most-copied Starter, its opening chance, and its share of all Starter copies). With no deck loaded or a role untagged, Analytics shows a plain-language prompt instead of a number.

**Replay Reader.** The 03 Replay workspace reads a YGO Omega replay code pasted into the page and shows the duel as a turn-by-turn timeline: turns, phases, draws, Sets, Summons, activations, cards sent to the Graveyard or banished, attacks, damage and LP payments with running LP totals, and the winner. Card passcodes in the timeline are named through the same YGOPRODeck lookup as the deck builder, batched 20 at a time. A passcode of 0 in the replay means the card was face-down or hidden at that point, so the timeline shows it as face-down and never guesses a name. When the replay carries a shared deck, its Main + Extra and Side Deck card counts are shown above the timeline.

**Sample decks.** Three decks load in one tap from the buttons under the deck list: Dark Magician (40 Main / 8 Extra / 5 Side), Blue-Eyes White Dragon (40 / 10 / 5), and Red-Eyes Black Dragon (40 / 8 / 5). Loading a sample replaces the current deck. Every card in each sample was checked against the YGOPRODeck database, and each sample stays inside the deck rules and the banlist limits.

## How the card database works

All card data comes from the YGOPRODeck API, called directly from the browser with `fetch()`:

| Use | Endpoint |
| --- | --- |
| Search by name (partial match) | `https://db.ygoprodeck.com/api/v7/cardinfo.php?fname=<name>&num=20&offset=0` |
| Search with filters (any combination; name optional) | `https://db.ygoprodeck.com/api/v7/cardinfo.php?fname=<name>&type=<type>&attribute=<attribute>&archetype=<archetype>&num=20&offset=0` |
| Fetch one or more cards by ID | `https://db.ygoprodeck.com/api/v7/cardinfo.php?id=<id>[,<id>...]` |
| Fetch a card by exact name | `https://db.ygoprodeck.com/api/v7/cardinfo.php?name=<exact name>` |

Each response returns the card's real `name`, `type`, `frameType`, `desc` (official card text), `race`, `attribute`, `atk`, `def`, `level`, `linkval`, `scale`, `archetype`, `banlist_info` (`ban_tcg` / `ban_ocg`: `Forbidden`, `Limited`, or `Semi-Limited`), `card_prices[]` (including `tcgplayer_price`), and `card_images[]` — including `image_url` (full art, `https://images.ygoprodeck.com/images/cards/<id>.jpg`) and `image_url_small` (thumbnails). Images are hot-linked from the YGOPRODeck CDN; no images are stored in this repo. `Forbidden` is shown in the site as Banned.

- **Search:** type a name in Card Preview, pick type / attribute / archetype filters, or do both → results appear with thumbnails. Click a result to preview its real card, text, stats and price, then add it to Main / Extra / Side Deck. Clear filters resets the dropdowns and the archetype box.
- **Prices:** the price shown is `tcgplayer_price` from `card_prices`, in USD, labelled in the site as "Prices from TCGplayer via YGOPRODeck". Cards with no price data, or `0.00`, show no price and are excluded from the deck total, with the count of unpriced cards shown next to the total.
- **Saved deck:** every deck change writes the current Main / Extra / Side card IDs to `localStorage` (`duel-mentor-saved-deck-v1`, same encoding as the share link). Role tags are stored alongside it (`duel-mentor-card-roles-v1`) and are also carried in the share-link encoding (`;r=<id>:s|x|i,...` for Starter / Extender / Interaction) when any Main Deck card is tagged. On page load, a `#deck=...` link is loaded first if present; otherwise the saved deck is restored and its cards are looked up by ID in batches of 20.
- **YDK import:** after parsing the numeric IDs, the site looks them up in batches of 20 by ID and fills in real names. IDs that do not match stay as ID-only entries — no names are ever invented.
- **Share link:** opening a `#deck=...` link parses the Main / Extra / Side card IDs from the link and looks them up in batches of 20 by ID, the same as a YDK import. The link carries only the IDs — nothing else is stored anywhere.
- **Banlist:** a card's banlist status comes only from its `banlist_info` in the API response. Cards with no `banlist_info` are treated as Unlimited and show no banlist label.
- **Cache:** looked-up cards and searches are cached in `localStorage` (`duel-mentor-card-cache-v1`, `duel-mentor-search-cache-v1`), so repeat searches and re-imports are instant and make no new requests.
- **Errors:** if the API is unreachable or returns an error, the site shows "Card database unavailable — check your connection and try again." A search with no matches returns an empty result (YGOPRODeck answers HTTP 400 for no matches — that is treated as "no cards found", not an error).
- **Requests:** the site keeps requests small (max 20 results per search, ID lookups batched 20 at a time) and caches aggressively.

## Current features

- Strategy room with creative-freedom slider and mentor notes.
- Card search against the YGOPRODeck database, with type, attribute and archetype filters (usable with or without a name), and framed card preview (real art, text, ATK/DEF, Level, Attribute, archetype, price).
- Card prices in Card Preview and deck lists, with a deck total (Main + Extra + Side, counting copies) from TCGplayer via YGOPRODeck.
- Deck saved automatically in this browser and restored on the next visit; a share link takes priority over the saved deck.
- Main / Extra / Side Deck tabs, with real deck limits enforced.
- Banlist check: Banned / Limited / Semi-Limited shown in Card Preview and deck lists, with a plain-language warning when a deck breaks a limit.
- Share deck link: one button makes a link for the current deck; opening the link loads it. Copy link button included.
- Sample decks: Dark Magician, Blue-Eyes White Dragon, and Red-Eyes Black Dragon, one tap to load.
- Import and export `.ydk` files (numeric card IDs are preserved), and copy or paste the deck as YDK text for simulators such as YGO Omega (Clipboard YDK). Exported files are named from the deck itself — strongest archetype, Main / Extra / Side counts, and date, for example `ghostrick-40main-10extra-5side-2026-12-12.ydk` — so multiple exports stay distinguishable.
- Role tags on Main Deck cards (Starter / Extender / Interaction / Other), saved in this browser and carried in share links; sample decks load with preset tags.
- Analytics: deck counts, unique Main Deck IDs, composition percentages, exact hypergeometric probability for opening at least one selected card in a five-card hand, and role calculations from your tags — Starter / Extender / Interaction access, no-starter opening (dead-hand risk), interaction density, and key Starter — each defined in plain language on the page, with prompts instead of numbers when a role is untagged.
- Replay Reader: paste a YGO Omega replay code to see a turn-by-turn timeline with real card names, running LP totals, and the winner. Decoding happens in the page: the code is base64 text holding raw DEFLATE data, which inflates to a BSON document (`GameSettings`, players, an optional shared deck, and `GameMessages`); the page reads that document and translates the game messages it recognises into timeline events.
- Responsive layouts for wide screens and narrow touch screens.
- Mobile workspace navigation can be horizontally scrolled rather than squeezing all tabs into a cramped row.

## Files

- `index.html` — website structure and workspace views.
- `styles.css` — Yu-Gi-Oh! table visual system and responsive styling.
- `app.js` — YDK parsing/export, YGOPRODeck client + cache, deck state, mentor logic, analytics, replay decoding, and prototype interactions.
- `logo.svg` — Duel Mentor logo, shown in the header and browser tab.
