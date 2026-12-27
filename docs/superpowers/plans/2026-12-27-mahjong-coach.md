# Mahjong Coach Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Browser riichi mahjong vs 3 bots that explains every decision, answers questions about any position, and supports step-by-step review.

**Architecture:** A pure reducer (`game.js`) replays `{init, actions}`; nothing else stores board state. Bots, advisor and AI receive only `viewOf(state, seat)`. The advisor computes numbers and short reasons; Claude only words longer explanations from them.

**Tech Stack:** Plain HTML/CSS/ES modules, no build step; `node --test`; vendored `@anthropic-ai/sdk` bundle; Playwright for the UI check.

**Spec:** `docs/superpowers/specs/2026-12-27-mahjong-coach-design.md`

## Global Constraints
- Everything lives in `mahjong/`; no timer file changes (README may gain a link).
- UI text is Japanese. Model default `claude-opus-5-6`. No API key in the repository.
- Tile id 0-135, kind = id>>2 (m 0-8, p 9-17, s 18-26, honours 27-33), red fives = ids 16, 52, 88.

## Review Focus
- Reload in the middle of a hand: resumes the same position.
- Storage full or blocked: play continues.
- AI error / bad key / offline / refusal: message shown, play continues.
- Asking about an earlier position: later tiles never appear in the prompt.
- AI text containing HTML: shown as text.

## Tasks
- [ ] 1. `tiles.js`, `shanten.js` (`shanten(counts, melds)`, `ukeire(counts, melds, remaining)`, `waits(counts, melds)`); tests on known hands
- [ ] 2. `score.js` (`scoreWin(ctx) -> {yaku, han, fu, base, points}|null`); tests on known hands
- [ ] 3. `game.js` (`newGame`, `newHand`, `apply`, `legal`, `nextHand`, `replay`) and `view.js` (`viewOf`)
- [ ] 4. `advisor.js` (`analyze(view, opts)`, `explain(view, analysis, action)`), `bot.js` (`decide(view, level)`); simulation test: 136 tiles, score sum, termination; leak test: shuffling hidden tiles leaves output unchanged
- [ ] 5. `ai.js` (`positionText`, `ask`), vendored SDK; prompt leak tests, error messages
- [ ] 6. `tileart.js`, `ui.js`, `index.html`, `style.css`, `sw.js`, manifest: play, advice, question, look-back, review, settings
- [ ] 7. Playwright run of a full game and review at phone size; README link
