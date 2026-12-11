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

## How the card database works

All card data comes from the YGOPRODeck API, called directly from the browser with `fetch()`:

| Use | Endpoint |
| --- | --- |
| Search by name (partial match) | `https://db.ygoprodeck.com/api/v7/cardinfo.php?fname=<name>&num=20&offset=0` |
| Fetch one or more cards by ID | `https://db.ygoprodeck.com/api/v7/cardinfo.php?id=<id>[,<id>...]` |
| Fetch a card by exact name | `https://db.ygoprodeck.com/api/v7/cardinfo.php?name=<exact name>` |

Each response returns the card's real `name`, `type`, `frameType`, `desc` (official card text), `race`, `attribute`, `atk`, `def`, `level`, `linkval`, `scale`, `archetype`, and `card_images[]` — including `image_url` (full art, `https://images.ygoprodeck.com/images/cards/<id>.jpg`) and `image_url_small` (thumbnails). Images are hot-linked from the YGOPRODeck CDN; no images are stored in this repo.

- **Search:** type a name in Card Preview → results appear with thumbnails. Click a result to preview its real card, text and stats, then add it to Main / Extra / Side Deck.
- **YDK import:** after parsing the numeric IDs, the site looks them up in batches of 20 by ID and fills in real names. IDs that do not match stay as ID-only entries — no names are ever invented.
- **Cache:** looked-up cards and searches are cached in `localStorage` (`duel-mentor-card-cache-v1`, `duel-mentor-search-cache-v1`), so repeat searches and re-imports are instant and make no new requests.
- **Errors:** if the API is unreachable or returns an error, the site shows "Card database unavailable — check your connection and try again." A search with no matches returns an empty result (YGOPRODeck answers HTTP 400 for no matches — that is treated as "no cards found", not an error).
- **Requests:** the site keeps requests small (max 20 results per search, ID lookups batched 20 at a time) and caches aggressively.

## Current features

- Strategy room with creative-freedom slider and mentor notes.
- Card search against the YGOPRODeck database, with framed card preview (real art, text, ATK/DEF, Level, Attribute, archetype).
- Main / Extra / Side Deck tabs, with real deck limits enforced.
- Import and export `.ydk` files (numeric card IDs are preserved).
- Analytics: deck counts, unique Main Deck IDs, composition percentages, and exact hypergeometric probability for opening at least one selected card in a five-card hand — labelled with real card names when known.
- Combo Lab notebook for recording a proposed line, starting conditions, intended outcome, and a possible interruption to investigate.
- What If? sandbox for hypothetical one-copy additions/removals and deck-size comparisons without changing the actual deck.
- Responsive layouts for wide screens and narrow touch screens.
- Mobile workspace navigation can be horizontally scrolled rather than squeezing all tabs into a cramped row.

## Files

- `index.html` — website structure and workspace views.
- `styles.css` — Yu-Gi-Oh! table visual system and responsive styling.
- `app.js` — YDK parsing/export, YGOPRODeck client + cache, deck state, mentor logic, analytics, and prototype interactions.
