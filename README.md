# VoiceKhata — बोलो, बिल बनाओ

**Your business runs on voice. Khatu makes sure every word counts.**

VoiceKhata is a voice-first operating system for India's small distributors. It doesn't just transcribe Hindi/Hinglish. It **understands the distributor's business**, **remembers how that business talks**, and **checks every transaction before it touches the books**.

> *"Gupta bhai ko 2 box laal wala sabun aur 3 peti Parle-G dena. Unke 1500 rupaye cash bhi mile hain, purane udhaar mein laga dena. Maggi mat daalna."*
>
> **Khatu understood:** a new order for Gupta Kirana (Lifebuoy ×2 box, from learned vocabulary; Parle-G ×3, peti = carton per the catalogue), Maggi **excluded**, a ₹1,500 cash payment ("unke" = Gupta) **applied to the oldest bill**. It then checks stock, credit and duplicates, and waits for one "haan".

> Theme: Livelihoods & small business · Phase 0 prototype + Phase 1 MVP

<p align="center"><b>Meet Khatu</b> — our mascot, a red bahi-khata with a munim's pencil. It listens, thinks, talks and celebrates as you work (see <code>/mascot</code>).</p>

## Run it (no keys needed)

```bash
npm i && npm run dev
```

Open http://localhost:3000. Speech recognition picks the best engine available:

- **Chrome / Edge**: the browser's free Web Speech API (`hi-IN`). Fastest.
- **Brave, Firefox, Safari**: these block or lack Google's speech service, so VoiceKhata switches automatically to **on-device Whisper** (free, private, runs in WebAssembly). The first use downloads a ~80 MB model, which is cached after that.
- **Gemini** (optional, free key from Google AI Studio) or **Sarvam AI** (optional key): cloud speech with the best accuracy for code-mixed Hindi, in any browser. Pick *Gemini AI* / *Cloud AI* under More → Settings.

Spoken replies (read-back, briefing, "kitna baaki") use the system voice when there is one (Windows, macOS, Android). Chrome and Brave on **Linux** have no voices, so VoiceKhata speaks with an **on-device Hindi/English voice** (Meta MMS-TTS, ~30 MB, cached), or with Sarvam's natural voice when `SARVAM_API_KEY` is set. Khatu speaks **Hindi by default**, even when the screen is in English. Change it under More → Settings → *Khatu speaks in*.

You can also type commands or tap the example phrases.

```bash
npm run test:parser   # 32 Hindi / Hinglish / Devanagari test phrases
npm run build         # production build → deploy to Vercel as-is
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

Seed data: 15 Indore retailers, 30 FMCG SKUs (HSN codes and GST slabs) and two weeks of generated order and payment history. Use **More → Settings → Reset demo** to start fresh.

## What makes it different

### 1. Transaction Intelligence: Khatu explains what it understood
Speak several things at once and Khatu shows one review panel, **"Khatu ने समझा"**, with a reason on every line:

| Understands | Example | Shown reason |
|---|---|---|
| Learned business vocabulary | "laal wala sabun" | *Learned term — approved by Rajesh on 29 Nov* |
| Pack sizes / unit conversion | "96 packet Maggi", "3 peti Parle-G" | *96 packet = 1 carton (catalogue: 96 × 70g)* · *peti = carton* |
| Shop habits | "parle" for a shop that always buys 80g | *Sharma usually takes Parle-G 80g (7 of 9 bills)* |
| Several actions in one breath | order + payment + stock question | numbered cards |
| Negative instructions | "Maggi mat daalna", "bina surf ke" | *Not to send: Maggi* |
| References | "**Unke** 1500 mile" | *"unke" = Gupta Kirana (from the sentence before)* |
| Payment allocation | "purane udhaar mein laga dena" | *Applied oldest-first: VK/26-27/0002 ₹1,500* |
| Repeat orders | "pichhli baar wala maal" | *Repeated from VK/26-27/0130 (3 days ago)* |
| Mid-sentence corrections | "das nahi baarah peti" | quantity 12 |
| Learned local units | "4 bandal Parle-G" | *Learned unit: 1 bandal = 12 packets → 1 carton* |
| Shop's agreed rate | Parle-G for Gupta | *Gupta Kirana's agreed rate ₹205 (list ₹215) — approved by Rajesh* |
| Business expressions | "khata mein daal do", "nakad sauda", "jaldi bhejna" | *On credit* · *Cash sale — paid now, linked to this bill* · *Urgent delivery* |

**When unsure, Khatu asks instead of guessing**, for products *and* shops. For an unknown "laal wala sabun" it offers *Lux · Vim · Lifebuoy · Kurkure*; for "Mahesh" it asks *Maheshwari Kirana or Jain Super Mart (owner Mahesh)?*. Answer by tapping a chip **or by voice** ("Lifebuoy", "doosra"), and the answer is learned. Tap any price to change it for this bill or save it as the shop's agreed rate. A payment can be linked to a specific bill (default: oldest first). Before anything is saved, **Khatu's checks** verify: all products matched, stock available (after what's already booked), credit exposure, unusually large order, and duplicate-within-30-minutes.

### Ask Khatu anything (free, on-device, no API key)
Questions in Hindi, Hinglish or English are answered **from your live books**, not from a script:

> *"मेरे दुकान में किस किस चीज़ की कमी है जो मुझे जल्दी ले लेना चाहिए?"* → **Restock soon:** each item with stock available, sales per day (last 14 days), days left, and how much to order, plus a one-tap **purchase list to your supplier on WhatsApp**.

A free on-device **question engine** (`src/lib/ask.ts`) routes the question to one of 15 tools and fills in the shop, product, team member and period it mentions ("aaj", "kal", "is hafte", "is mahine", "30 din"). Each tool computes its answer with the same functions the dashboard uses:

| Ask | Tool |
|---|---|
| "Kis cheez ki kami hai?", "kya mangwana hai?" | restock (days of stock left = available ÷ daily sales) |
| "Is hafte sabse zyada kya bika?" / "Kaunsa maal nahi bik raha?" | best sellers / slow movers |
| "Aaj kitni bikri hui?", "kal ka business kaisa raha?" | sales with comparison |
| "Kiska paisa sabse zyada atka hai?", "30 din se purana udhaar?" | dues |
| "Aaj kitna paisa aaya?" | collections (verified vs unverified) |
| "Gupta kya-kya leta hai?" → "aur Sharma ka?" | shop profile, with follow-ups |
| "Kaun si dukan ne kaafi din se order nahi diya?" | shops gone quiet vs their usual rhythm |
| "Sabse bade grahak?", "Kaunsi delivery baaki hai?", "Amit ne aaj kya kiya?", "Kuch gadbad?", "Maggi kitni bachi?", "Gupta ka aakhri bill" | top customers, deliveries, team, radar, stock, bills |

Every answer is a card with a spoken reply, a table, a **"how this was calculated"** line and follow-up questions. Off-topic questions get suggestions, never a made-up answer. Transactions ("Gupta ko 2 box lux…") still go through the parser and review card. `npm run test:ask` checks 36 routing cases.

**Live:** anything recorded in one tab or window updates every other open tab instantly (the owner's dashboard updates as the salesman speaks). Across phones, the same happens through cloud sync when Supabase is configured (its free tier is enough).

### 2. Shared Business Memory: "your business remembers"
`/memory` holds what Khatu has learned about *this* distributor:
- **Vocabulary** ("laal wala sabun" = Lifebuoy): who taught it, the sentence it came from, who approved it and when. Shown as it was spoken.
- **Local units** ("1 bandal = 12 packets", for any or one product), **business expressions** ("khata mein daal do" = credit, "nakad sauda" = cash sale, "jaldi bhejna" = urgent; add your own) and **shop rates** (negotiated prices, applied to bills automatically).
- **Approval:** the owner's corrections apply to the whole team at once. A salesman's correction (or proposed shop rate) works on his own phone but **waits for owner approval** before it reaches everyone, so one slip can't corrupt the team's vocabulary or prices.
- **Undo and history:** revoke any term; past bills are unchanged and removed terms stay visible in history.
- **Shop habits** (derived from bills) and **pack sizes** (from the catalogue), which Khatu uses and explains.
- Synced across phones with the rest of the data.

### 3. Exception Radar: the dashboard tells the owner what's wrong
Instead of ten screens of numbers, **"आज ध्यान देना है"** (Needs your attention) surfaces only what needs a human:
payment claimed but **not verified** · possible **duplicate bill** · **urgent order not dispatched** · **booked beyond stock** · **stock count mismatch** · deliveries **overdue > 24 h** · delivered **without proof** · **unusually large** order · dues **> 30 days** · voice bill **never sent** to the retailer · payment **not linked to any bill** (advance) · team-taught terms and rates **awaiting approval**.
One-tap actions (*Verified in bank*, *Cancel duplicate*) and the spoken morning briefing ends with *"आज 3 बातें ध्यान देने वाली हैं…"*.

### 4. Financial reliability
- **Append-only books.** Amounts are never edited or deleted. A wrong bill is **cancelled** (kept, struck through, with reason) and a wrong payment is **reversed**. Balances are always *derived* from entries, never stored.
- **Derived stock with real stages.** confirm → *reserve* → **dispatch** (stock leaves the godown, "Dispatch all" for the van) → **deliver**. A failed delivery returns the stock. On hand = opening + append-only **stock moves**, with deterministic per-attempt ids, so retries and sync can't double-deduct and a re-dispatch deducts again. Physical counts are recorded as adjustments, not overwrites.
- **Payments know their bill.** Delivery cash and cash sales link to their bill; other payments go oldest-first unless you pick a bill; anything beyond all bills shows as an advance.
- **Payments are proven, not assumed.** Cash in hand and gateway callbacks are verified. A UPI or cheque payment someone only *said* was received stays **unverified** until the owner checks the bank (or a Razorpay webhook confirms it).
- **Audit trail** (`/activity`): every bill, payment, delivery, count and memory change, with who, when and source (voice / manual / gateway / sync).
- **Safe sync.** Client-generated unique ids make pushes idempotent (retries can't double-post; webhook payments use the gateway's payment id). Append-only collections merge by union, and status fields merge **monotonically** (cancelled, delivered and verified never revert), so two offline phones can't overwrite each other's money.

### 5. Measured accuracy, per field
`npm run test:parser` runs a 55-utterance corpus across 13 categories (Hinglish, Devanagari, Hindi number words like *dhai / sadhe teen / sava*, negation, corrections, multi-intent, references, repeats, field work, learned vocabulary, filler speech). It reports **intent, shop, product, quantity, unit, amount, exclusion and expression accuracy separately**. Current result on these transcripts: 100% on all fields. This measures understanding of *clean text*; recognition errors from real speech in noisy shops have to be measured in the field (More → Pilot metrics tracks corrections per utterance).

## Phase 1: MVP for the pilot

Everything below works with **no keys** on a single phone. Add the optional env vars and the same build turns into a multi-phone, production-grade setup.

| Phase 1 goal | What's built | Needs keys? |
|---|---|---|
| **Real accounts & onboarding** | `/welcome`: try the demo, **set up my business** (GSTIN validated with checksum, state read from the GSTIN, UPI ID, owner PIN), or **join my team** with a code | – |
| **Roles** | Owner / Salesman / Delivery, each with its own 4-digit PIN and its own navigation. Salesmen can't see team, settings or metrics. Delivery staff can't book orders | – |
| **Catalogue import** | `/import`: Excel, CSV and **Tally exports** (title rows skipped, columns auto-detected, mapping editable), or a **photo of a rate list** (Hindi + English OCR in the browser) | – |
| **Field force** | `/visits`: the day's beat sorted by longest gap, follow-ups due, voice visit logs (*"Gupta ki dukan band thi"*, *"Verma ke yahan visit kiya, kal order denge"*) | – |
| **Delivery** | `/deliveries`: pending drops, cash/UPI collected, **retailer signature as proof of delivery**, or by voice (*"Sharma ka maal deliver ho gaya, 3000 cash mila"*), which posts straight to the ledger | – |
| **Offline capture** | A service worker caches the app. Orders are saved on the phone and sync when the network returns. The header dot shows offline or synced | – |
| **Proper GST invoices** | Inter-state supplies get **IGST** automatically. B2B/B2C detection from the retailer's GSTIN. **e-invoice JSON preparation/export** (IRP INV-01 v1.1 schema). *Not* registration: an IRN and signed QR come only from reporting to the IRP, which isn't integrated yet | – |
| **Pilot metrics** | `/metrics`: % orders by voice, speak→invoice median (target < 2 min), accuracy without correction (target > 85%), team active today | – |
| **Cloud sync (multi-phone)** | `/api/sync`: two-way, last-write-wins on `updatedAt`, incremental pulls by server time. Owner taps *Turn on cloud sync*, teammates join with a code/QR | Supabase |
| **Production speech-to-text** | `/api/stt` → Gemini (audio in, Hinglish transcript out, with your shop and product names as spelling hints) or Sarvam AI (`saarika`) for code-mixed Hindi. Recorder with silence detection. Pick it under More → Settings | Sarvam |
| **WhatsApp Business API** | `/api/whatsapp` sends bills to the retailer's number from the invoice screen (template support for outside the 24h window) | Meta |
| **Payment links + reconciliation** | `/api/payments/link` creates a Razorpay link per bill. `/api/payments/webhook` verifies the signature and posts the payment into the ledger, and every phone picks it up on the next sync | Razorpay |

Demo PINs: **Rajesh (owner) 1111 · Amit (salesman) 2222 · Ravi (delivery) 3333**.

### Turning on the integrations

Copy `.env.example` and set only the ones you need (locally in `.env.local`, or on Vercel → Settings → Environment Variables):

1. **Supabase**: create a project, run [`supabase/schema.sql`](supabase/schema.sql) in the SQL editor, then set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. The key stays on the server. RLS is on with no policies, so the public anon key can read nothing.
2. **Cloud speech**: set `GEMINI_API_KEY` (free at https://aistudio.google.com/apikey; optional `GEMINI_MODEL`, default `gemini-flash-latest`; if that name is unavailable for your key, the server picks the newest Flash model it can use) and/or `SARVAM_API_KEY`. With both, Gemini is used first and Sarvam takes over if Gemini fails. Sarvam's voice replies still need `SARVAM_API_KEY`.
3. **WhatsApp Cloud API**: set `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID`. Optionally set `WHATSAPP_TEMPLATE`, an approved template with one body variable.
4. **Razorpay**: set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`. Then add a webhook to `https://<your-app>/api/payments/webhook` for `payment_link.paid` and set `RAZORPAY_WEBHOOK_SECRET`.

`GET /api/status` reports which integrations are on (booleans only). The More → Settings screen shows the same.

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
src/lib/nlu/        normalize.ts · match.ts · parse.ts   ← the voice brain (pure TS, unit-tested)
src/lib/domain.ts   GST maths (CGST/SGST/IGST), invoice numbering, FIFO ledger, ageing, briefing
src/lib/gst.ts      GSTIN checksum, state codes, e-invoice JSON
src/lib/store.ts    Zustand + localStorage: users/roles, orders, deliveries, visits, sync merge
src/lib/sync.ts     cloud sync engine (push changed, pull since), integration status
src/lib/importer.ts Excel / CSV / Tally / photo-OCR import with header detection
src/lib/voice.ts    browser speech hook, Sarvam cloud recorder, TTS
src/components/Khatu.tsx   the animated mascot (pure SVG + CSS, 7 states)
src/app/(app)/      / · /order · /orders · /invoice · /dues · /stock · /visits · /deliveries · /import · /team · /metrics · /more
src/app/welcome/    onboarding: demo · set up business · join team
src/app/r/          retailer-facing bill page (data travels in the URL hash)
src/app/api/        status · workspace · sync · stt · whatsapp · payments/link · payments/webhook
supabase/schema.sql cloud tables
public/sw.js        offline service worker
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

Push to GitHub and import the repo in Vercel with default settings. With no env vars it runs as a single-phone app. Add the env vars above to switch on sync, cloud speech, WhatsApp and payments.

## Honest status

Not done yet, and named plainly:
- **Not field-validated.** No distributor pilot has run yet. The next step is 3 distributors, observing how salesmen actually speak, correction rate, billing time and manual fixes.
- **Paid integrations** (Supabase sync, Sarvam, WhatsApp Business, Razorpay) are implemented but **not tested end-to-end** without real keys.
- **e-invoicing:** JSON export only. No IRP submission, IRN or signed QR.
- **Authentication:** PINs are a shared-phone lock. Production needs Supabase Auth (phone OTP), server-side role authorisation, and recovery.
- **Retailer bill links** carry the bill in the URL hash. Production should use an opaque, revocable token served by the backend.

## Notes and limits (prototype)

- Without Supabase, data lives in `localStorage` on each phone. With it, phones sync through the server.
- PINs are a device lock for shared phones, not passwords. The join code is the workspace secret. Before scaling past the pilot, move to Supabase Auth (phone OTP) and per-user tokens.
- GSTIN and UPI ID are demo values. Change them under **Settings** on Home. GST rates follow the Sept 2025 slabs and are indicative.
- Speech recognition quality depends on Chrome's `hi-IN` model. Production would use Sarvam or Whisper tuned on trade vocabulary.
