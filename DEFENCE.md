# ImmunoBridge: defence guide

A 10-minute live demo, where each thesis claim lives in the code, and answers to the questions examiners are likely to ask.

---

## Before you present (the day before)

1. **Keys.** `backend/.env` has a working `GROQ_API_KEY` (and `ELEVENLABS_API_KEY` if you have it). Open the app, then **Profile → Services**: AI translation and Voice input should both say **Ready**.
2. **Get the Hausa checked.** In **Profile → Team → Add a person**, create a *Hausa reviewer* account for your Hausa speaker and give them the username and password shown. They use the **Check** screen to approve or fix each draft. More checked phrases make the BLEU test stronger, because it currently runs on only 6.
3. **Record a few native voices.** On the Check screen, use "Record my voice saying it" for 3–5 common phrases. Playing a real Hausa voice during the demo is memorable.
3a. **Download voices on each phone.** Profile → Hausa voices → **Download**, so Hausa plays offline in a real voice (the app never reads Hausa with the phone's robotic voice).
3b. **Prepare voices.** In **Insights → Prepare voices**, create the ElevenLabs audio for every checked phrase so nothing has to load in front of the panel. The first clip takes about 6 seconds; saved ones play instantly.
3c. **Technical details.** Turn **Profile → Show technical details** *on* for the defence (timings, model, sources), and leave it *off* on phones you give to health workers.
4. **Run the evaluations once.** Go to **Insights → Run BLEU test**, and record 3–5 WER samples, so the numbers are already on screen.
5. **Warm the phrasebook.** Translate the sentences you will use in the demo once, so step 3 below shows the "AI → instant" effect on a *new* sentence of your choice.
6. **Phone.** Install the app on your phone (browser menu → *Add to Home screen*). Voice needs HTTPS on a phone: run `ngrok http 3000` and open the https link. Charge the phone and turn auto-lock off.
6b. **Presenting from the laptop.** Stop any running servers, then run `./run-local.sh present` and open http://localhost:3000. Use Chrome's device toolbar (Ctrl+Shift+M) to show the phone layout on the projector.
7. **Backup plan.** If the venue Wi-Fi fails, that's your offline demo (step 6). Keep a short screen recording of the full demo just in case.

---

## Demo script (≈10 minutes)

| # | Do this | Say this |
| --- | --- | --- |
| 1 | Show the **sign-in** screen and log in. | "Only authorised staff use it. Passwords are hashed with scrypt and sessions can be revoked. There are three roles: health worker, Hausa reviewer and supervisor." |
| 2 | **Home → I'll speak.** Say "Has your child received any vaccines before today?" | "Whisper transcribes, then the phrasebook answers in about **2 ms**. This is a cache hit (thesis Step 4–5)." |
| 3 | Type a **new** sentence, e.g. "Please wash your hands before you hold the baby." | "Not in the phrasebook, so it goes to the AI (about **750 ms**). Notice *Saved to phrasebook*." |
| 4 | Send the **same** sentence again. | "Now it's a cache hit, about **1 ms**. That is the Dynamic Memoization algorithm: the database grows with use (Step 6)." |
| 5 | **Household** mic: the caregiver says a Hausa sentence. | "It's bidirectional (Pipeline B): Hausa → English for the worker." |
| 6 | Turn **Wi-Fi off**, then send a saved phrase and a new one. | "Offline, saved sentences still translate from the phone's own copy. New ones are refused rather than guessed (thesis 3.3.4)." |
| 7 | Type "…next dose in **two** weeks". | "A near-match to a *four weeks* phrase is rejected, because numbers and negations must agree. That's a clinical safety rule." |
| 8 | **Phrases** → open a phrase → play the native voice. | "Native recordings play first, ElevenLabs second (each clip generated once and saved), then the phone voice." |
| 9 | **Home → How ImmunoBridge works.** | Walk through the 5 steps with the live numbers. |
| 10 | **Insights.** | "Section 3.5 metrics, all measured, nothing hard-coded: latency hit vs. miss, BLEU with vs. without the phrasebook, and WER." |
| 11 | **Profile → Team**, then sign in as the reviewer → **Check**. | "This is how `is_verified` becomes true (thesis Step 6): a Hausa speaker, not a developer, confirms each translation in plain language." |

---

## Where each thesis claim is implemented

| Thesis | Code |
| --- | --- |
| 3.3.2 Pipeline A (worker → household) and B (household → worker) | [frontend/src/lib/translate.js](frontend/src/lib/translate.js), [backend/app/translation.py](backend/app/translation.py) |
| 3.3.3 Dynamic Memoization and Caching Algorithm | [backend/app/translation.py](backend/app/translation.py) |
| Step 4, cache query (fuzzy, with clinical guards) | [backend/app/matching.py](backend/app/matching.py) |
| Step 6, AI fallback + `INSERT … is_verified = False` | `translation._remember` in [translation.py](backend/app/translation.py) |
| Step 7–8, speech output | [backend/app/services/speech.py](backend/app/services/speech.py), [frontend/src/components/ui/AudioButton.jsx](frontend/src/components/ui/AudioButton.jsx) |
| 3.3.4 Offline resilience | [frontend/src/lib/offlineCache.js](frontend/src/lib/offlineCache.js), [frontend/public/sw.js](frontend/public/sw.js) |
| 3.3.1 Seed data | [backend/app/seed_phrases.py](backend/app/seed_phrases.py) |
| 3.4 SQLite for user authentication | [backend/app/security.py](backend/app/security.py), [backend/app/routers/auth.py](backend/app/routers/auth.py) |
| 3.5 BLEU, WER, latency | [backend/app/evaluation.py](backend/app/evaluation.py), [backend/app/routers/metrics.py](backend/app/routers/metrics.py) |
| Tests | [backend/tests/test_api.py](backend/tests/test_api.py) (`venv/bin/python -m unittest -v`) |

---

## Changes since the written thesis (state them before you're asked)

- **Llama 3.3 → gpt-oss-120b.** Groq retired Llama 3.3. The model is a setting (`GROQ_TRANSLATION_MODEL`), so the architecture didn't change. gpt-oss-120b was chosen by measuring the available models on the reviewed phrases.
- **Phrasebook-grounded AI (an addition).** The cache now also *guides* the AI: approved terms plus related reviewed examples are sent with each request. This is a form of retrieval-augmented generation, and it raised BLEU from about 12–14% to about 25% on the reviewed set.
- **Fuzzy matching, not exact `WHERE source_text = input`.** It tolerates punctuation, case and small wording changes, with a safety rule that numbers and negations must agree.
- **Voice capture uses Whisper**, not the browser Web Speech API, because Web Speech has no reliable Hausa support in browsers.
- **Audio caching (an addition).** Generated speech is stored once and reused (`tts_cache` table).
- **Architecture.** It's a client–server PWA with a FastAPI backend, not strictly "serverless".

---

## Likely questions

**Why not just use Google Translate?**
General tools lack clinical vocabulary and can't be controlled or audited. Here the common sentences are human-reviewed, the AI is constrained by approved terminology, every AI answer is labelled "Not yet reviewed", and the most common phrases work offline.

**How do you know the translations are correct?**
Reviewed phrases are checked by a Hausa speaker in the app's review workflow. AI output is flagged as unreviewed until approved. BLEU measures the AI against reviewed references.

**Your BLEU is only about 25%. Is that bad?**
BLEU with a single reference is harsh for Hausa: correct paraphrases score low, and spelling varies (e.g. hooked letters ɗ/ƙ vs. plain d/k). The point of the measurement is *comparative*: grounding in the phrasebook nearly doubled it. In the field, reviewed phrases are served verbatim, and those are what workers mostly use.

**Isn't the BLEU test cheating by giving the AI the answers?**
No. It's leave-one-out: the sentence being scored is excluded from its own examples ([metrics.py](backend/app/routers/metrics.py)).

**Who verifies the AI translations? Your thesis only says `is_verified = False`.**
A *Hausa reviewer* account. The supervisor creates it, and the reviewer only sees a Check screen that shows one phrase at a time and asks "do these mean the same thing?" Only checked phrases are treated as verified, and only those are used as BLEU references.

**Why three roles? Isn't that extra complexity?**
It's part of the authentication the thesis already specifies (3.4). Health workers get a simple translator. Reviewers can be non-technical Hausa speakers. Supervisors manage access and can switch off a departing staff member's account immediately.

**What happens with no internet?**
The phone has its own copy of the phrasebook and saved audio. Saved sentences translate in milliseconds. Unknown sentences are refused, and the worker can pick a ready-made phrase.

**Why fuzzy matching? Isn't that risky clinically?**
Similarity must be at least 88/100, *and* the numbers and negations must match, so "two weeks" can't return "four weeks" and "do not rub" can't return "rub". These rules are covered by tests.

**How is data protected?**
- **No public sign-up:** after the first (supervisor) account, only the supervisor can add people. Everyone added must replace their temporary password before the server lets them do anything.
- **Passwords:** hashed with scrypt.
- **Sessions:** random tokens stored only as SHA-256 hashes. A password change or reset signs out other devices.
- **Throttling:** login and password-change attempts are throttled.
- **Roles:** checked on every endpoint. Only reviewers mark translations as checked; only the supervisor deletes, manages the team or sees insights.
- **Live server:** security headers on the app and API, API docs hidden in production, HTTPS everywhere (also required for the microphone), and API keys kept in environment variables, never in the code.
- **No patient data is stored:** only phrases, and translation logs linked to the health worker.

**Where is it hosted?**
The app is on Netlify (HTTPS, installable on phones) and the API on Render with a persistent disk for the SQLite database and voice clips. See DEPLOY.md.

**Does the system improve over time?**
Yes, in three ways: every AI answer becomes a cached phrase, every generated voice clip is saved, and reviewers turn learned phrases into reviewed ones, which improves the AI's examples.

**What about Mada and Eggon?**
They are planned for v2.0. The design is language-agnostic (a phrasebook column plus prompts), but there's no speech corpus for them yet.

---

## Honest limitations (good to state yourself)

- 102 of 114 starter phrases are drafts awaiting a fluent Hausa reviewer.
- BLEU has been measured on a small reviewed set (6 English → Hausa sentences). It gets more meaningful as more are reviewed.
- Whisper's Hausa accuracy varies with accent and noise. WER samples quantify this.
- ElevenLabs' Hausa pronunciation should be checked by a speaker. Native recordings are preferred for that reason.
- The phone microphone needs HTTPS outside `localhost`.
