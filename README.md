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

This is a static front-end prototype. It requires no Node.js, npm, build step, or API key. Some mobile browsers restrict local-file features; when we move to hosted testing, the site will be served from a normal HTTPS website address.

## Current prototype

- Strategy room with creative-freedom slider and clearly labelled sample mentor replies.
- Main / Extra / Side Deck tabs.
- Import and export `.ydk` files (numeric card IDs are preserved).
- Card selection and preview placeholder.
- Analytics: deck counts, unique Main Deck IDs, composition percentages, and exact hypergeometric probability for opening at least one selected ID in a five-card hand.
- Combo Lab notebook for recording a proposed line, starting conditions, intended outcome, and a possible interruption to investigate.
- What If? sandbox for hypothetical one-copy additions/removals and deck-size comparisons without changing the actual deck.
- Responsive layouts for wide screens and narrow touch screens.
- Mobile workspace navigation can be horizontally scrolled rather than squeezing all tabs into a cramped row.

## Important limitations

This is a front-end prototype. It is **not connected to a live AI, card database, official card text/rulings, banlists, or a Yu-Gi-Oh! rules engine**. Combo Lab records notes but does not validate combos. What If? performs structural arithmetic only. Analytics does not infer starter status, combo consistency, matchup strength, or deck quality. The opening-hand calculation is mathematically exact for imported card counts under its stated assumptions, but it does not model effects that change the hand or deck.

## Files

- `index.html` — website structure and workspace views.
- `styles.css` — visual system and responsive styling.
- `app.js` — YDK parsing/export, deck state, analytics, and prototype interactions.
