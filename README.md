# VoiceKhata — बोलो, बिल बनाओ

**Voice-first ordering, GST billing and udhaar for India's distributors.**
A salesman says *"Sharma ji ko 10 peti Parle-G aur 5 carton Maggi"*. VoiceKhata reads the order back, the salesman says *"haan"*, and the GST invoice and WhatsApp bill with a UPI link are ready in seconds.

> Theme: Livelihoods & small business · Round 2 prototype (Phase 0)

## Run it (no keys, no backend)

```bash
npm i && npm run dev
```

Open http://localhost:3000 in **Chrome** (desktop or Android). Chrome supports the Web Speech API in Hindi (`hi-IN`).
In other browsers the mic is disabled, but you can still type commands or tap the example phrases.

```bash
npm run test:parser   # 27 Hindi / Hinglish / Devanagari test phrases
npm run build         # production build (all routes static → deploy to Vercel as-is)
```

## What works

| Feature | Try it |
|---|---|
| 🎤 **Voice order** (Hindi, Hinglish, Devanagari) | *"Sharma ji ko 10 peti Parle-G aur 5 carton Maggi"* |
| 🔊 **Spoken read-back + voice confirm** | The app reads the order back. Say *"haan"* or *"nahi"* |
| 🧾 **GST invoice**: HSN, CGST/SGST split, round-off, amount in words, UPI QR | Open any bill, then *Print / PDF* |
| 💬 **WhatsApp share**: bill summary plus a link to the retailer's bill page | *WhatsApp* button on a saved order |
| 🏪 **Retailer view** (`/r#…`): bill, total due, pay by UPI, "kitna baaki?" spoken aloud | Open the link inside the WhatsApp message |
| 📒 **Udhaar**: "kitna baaki?" by voice, payment by voice, FIFO ageing, risk flags, WhatsApp reminders | *"Gupta ka kitna baaki hai?"*, *"Verma ne 5000 diye UPI se"* |
| 📦 **Stock**: deducted on every order, low-stock alerts, voice query | *"Maggi ka stock kitna hai"* |
| 🧠 **Teach once, it remembers** (wow factor) | *"Gupta ko 2 box laal wala sabun"* matches Lux. Tap it, pick Lifebuoy, and say it again. It is now 🧠 learned |
| ☀️ **20-second morning briefing**, spoken | *"Aaj ka hisaab sunao"* button on Home |
| 🔀 **Several commands in one breath** | *"Khan bhai ko 3 crate coke, Jain ne 2000 diye aur Dhara kitna bacha"* gives 3 cards |
| 🌐 Hindi / English UI toggle, mobile-first PWA | हिं / EN in the header |

Seed data: 15 Indore retailers, 30 FMCG SKUs (HSN codes and GST slabs) and two weeks of generated order and payment history. Use **Settings → Reset demo data** to start fresh.

## How the voice pipeline works

```
🎤 Web Speech API (hi-IN)
 → normalize.ts   Devanagari → Roman, "sadhe teen hazar" → 3500, "do" (2) vs "de do" (give)
 → parse.ts       split clauses on aur / , / phir → intent per clause
                  (order | payment | dues | stock | briefing)
 → match.ts       learned aliases first → Fuse.js fuzzy match on phonetic keys,
                  over THIS distributor's closed catalogue + retailer list
 → order card     confidence badges, tap to correct → correction is saved as an alias
 → speak()        Hindi read-back → listen for "haan"/"nahi" → save order, deduct stock, ledger
```

The key design choice: we **match against a closed set** (this distributor's own products and shops), never free text. **Nothing is saved without confirmation.** **Every correction becomes training data.** `parse()` is a pure function, so an LLM or a production STT can replace any stage later.

## Code map

```
src/lib/nlu/      normalize.ts · match.ts · parse.ts      ← the voice brain (pure TS, unit-tested)
src/lib/domain.ts GST maths, invoice numbering, FIFO ledger, ageing, briefing
src/lib/store.ts  Zustand + localStorage (offline-friendly, no backend)
src/lib/voice.ts  speech recognition hook + TTS
src/lib/share.ts  WhatsApp text, UPI deep links, retailer-link payload
src/app/(app)/    /  dashboard · /order voice · /invoice · /orders · /dues · /stock
src/app/r/        retailer-facing bill page (data travels in the URL hash)
scripts/test-parser.ts
```

## 3-minute demo script

1. **(0:00) Home → ▶ "Aaj ka hisaab"**: the app speaks the morning briefing. Open with this.
2. **(0:20) Problem**: 1.2 crore kiranas, orders on paper and WhatsApp voice notes, bills hours late.
3. **(0:40) Bolo** → *"Sharma ji ko 10 peti Parle-G aur 5 carton Maggi"* → read-back → *"haan"* → invoice → WhatsApp → the retailer's bill page on a phone with UPI pay.
4. **(1:40) Teach once** → *"Gupta ko 2 box laal wala sabun"* matches Lux. Correct it to Lifebuoy once and say it again: 🧠 learned.
5. **(2:10) Udhaar** → *"Gupta ka kitna baaki hai?"*, then *"Gupta ne 5000 diye"* → the balance updates.
6. **(2:30) One breath, three jobs** → the multi-command example.
7. **(2:40) Vision**: retailer voice-note ordering, then credit built on verified ledger data.

## Deploy

Push to GitHub and import the repo in Vercel with default settings. Nothing needs configuring: every route is static and the data lives in the browser.

## Notes and limits (prototype)

- Data is stored in `localStorage` per browser. Production would use Postgres/Supabase with offline sync.
- GSTIN and UPI ID are demo values. Change them under **Settings** on Home. GST rates follow the Sept 2025 slabs and are indicative.
- Speech recognition quality depends on Chrome's `hi-IN` model. Production would use Sarvam or Whisper tuned on trade vocabulary.
