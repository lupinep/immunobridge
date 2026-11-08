# ImmunoBridge

**A mobile NLP-based translation system for enhancing communication in immunization campaigns**
BSc Computer Science final-year project · Nasarawa State University, Keffi

ImmunoBridge lets a health worker hold a two-way conversation with a Hausa-speaking household. The worker speaks or types English; the household hears Hausa (or Nigerian Pidgin). The caregiver answers in Hausa; the worker reads English. Common clinical sentences come from a reviewed phrasebook stored on the phone, so they work instantly and without a network.

---

## How it works

Translation follows the thesis's *Dynamic Memoization and Caching Algorithm* (section 3.3.3), implemented in [backend/app/translation.py](backend/app/translation.py):

1. **Phrasebook (SQLite) lookup.** The sentence is normalised and fuzzy-matched against saved phrases. Two safety rules apply: a match must score at least 88 / 100, and the numbers and negations in both sentences must agree, so "next dose in *two* weeks" never returns the "*four* weeks" translation and "do not rub" never matches "do rub".
2. **Cloud AI on a miss.** A Groq-hosted model (default `openai/gpt-oss-120b`, since Llama 3.3 was retired) translates the sentence. The request is *grounded in the phrasebook*: the approved clinical terms found in the sentence (e.g. measles → *bakon dauro*) and the three most related reviewed translations go with it. On the reviewed set this roughly doubled BLEU (about 12–14% without grounding vs about 25% with it, 6 sentences). The answer is saved to the phrasebook as *unverified* for a reviewer to check, so the database grows with use.
3. **Offline.** If the server is unreachable, the phone answers from its own copy of the phrasebook using the same rules. A sentence that isn't saved is reported as unavailable; the app never guesses.

Speech: Groq Whisper turns recordings into text (told whether to expect English or Hausa). Playback prefers a **native Hausa recording** made by a real speaker, then ElevenLabs, then the phone's built-in voice. Every ElevenLabs clip is stored on disk and in the `tts_cache` table, keyed by model, voice, language and text, so the same sentence never calls ElevenLabs twice. The service worker also keeps clips on the phone for offline playback. Workers choose a female or male voice in their profile.

## Features

- **Sign-in with three roles.** Passwords are hashed with scrypt; sessions are revocable bearer tokens.
  - **Health worker:** Home, Talk and Phrases, in plain language.
  - **Hausa reviewer:** a simple *Check* screen showing one phrase at a time ("Yes, this is correct" / "Fix the Hausa" / "Record my voice" / "Skip"). No staff lists or statistics.
  - **Supervisor:** everything, plus a Team page (add a person and hand them a username and password, change roles, switch accounts off), Insights, evaluations, and "Prepare voices".

  Only the very first account can sign up (it becomes the supervisor); after that there is no public sign-up. People the supervisor adds must replace their temporary password at first sign-in, and the server refuses everything else until they do. The supervisor can reset a forgotten password or switch an account off.
- **Security.** scrypt password hashing; random session tokens stored only as SHA-256 hashes; login and password-change throttling; role checks on every endpoint; security headers on the app and API; API docs hidden in production; no CORS (the app proxies `/api`); API keys only in environment variables and never in Git.
- **Plain language by default.** Health workers and reviewers never see technical terms. The supervisor can turn on **Show technical details** (Profile) to see timings, the AI model and where each answer came from, which is useful for demos.
- **Conversation screen.** A chat-style thread with large mic buttons for each side, typed input, and a sheet of ready-made phrases grouped by topic. It works offline.
- **Phrasebook of 114 starter phrases** across greetings, consent, vaccines, side effects, aftercare, schedule, child history, concerns and household replies. They follow the national schedule (birth; 6, 10 and 14 weeks; 9 months), single-dose HPV for girls, and house-to-house practice (finger and door marking).
- **Review workflow.** Reviewers mark translations as checked or fix them, and only the supervisor can delete. A worker's correction goes back for checking, and unchecked translations are labelled everywhere ("Not yet checked by a Hausa speaker").
- **Native voice studio.** Record or upload a Hausa speaker's voice for any phrase.
- **Insights.** Measured latency for cache hits vs. AI, cache hit rate, learned phrases, saved voice clips and ElevenLabs calls avoided, plus reviewer tools that compute **BLEU** (plain vs. phrasebook-grounded, leave-one-out) and **WER** (thesis section 3.5). Nothing is hard-coded; unmeasured values show as "—".
- **"How ImmunoBridge works"** (Home). The algorithm step by step with this server's live numbers, for demos and the defence.
- **Installable PWA.** In a production build, a service worker keeps the app usable without a network.

> **Phrasebook review needed.** Only the original 12 phrases are marked as checked. The other 102 are drafts written for this project and show **Not yet checked** until a fluent Hausa speaker checks them on the *Check* screen. Please do this before field use.

---

## Project structure

```
backend/
  main.py                    entry point (uvicorn main:app)
  app/
    __init__.py              FastAPI app factory
    config.py                settings from environment / .env
    database.py              schema, migrations, seeding
    security.py              password hashing, sessions, auth dependencies
    matching.py              normalisation + fuzzy lookup with clinical guards
    translation.py           the caching algorithm
    evaluation.py            BLEU and WER
    seed_phrases.py          starter phrasebook (114 phrases)
    services/                groq_client.py · speech.py (ElevenLabs + clip cache) · offline_terms.py
    routers/                 auth · translate · phrases · metrics · voices · system
  tests/test_api.py          42 API tests (no keys or network needed)

frontend/src/
  app/                       layout, page, global styles
  context/AuthContext.jsx    session state
  lib/                       api client, offline phrasebook, translate, audio helpers
  hooks/                     useRecorder, useConnectivity, usePhrases, useSetting
  components/
    auth/                    sign in / create account
    shell/                   app shell, bottom navigation, profile sheet
    home/ conversation/ review/ phrasebook/ insights/
    ui/                      icons, sheet, orb, audio button, avatar, notice
```

---

## Running it

**Quickest (on this laptop):**

```bash
./run-local.sh            # development: reloads while you edit
./run-local.sh present    # presentation: fast production build with offline support
```

Then open http://localhost:3000. Ctrl+C stops both the API and the app. The script needs Node.js 20.9+ (`nvm install 22`) and the backend virtual environment described below. For a presentation, use `present` mode: it's faster, and the microphone and offline features work on `localhost`.

### Step by step

**Backend** (Python 3.10+)

```bash
cd backend
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env          # add GROQ_API_KEY / ELEVENLABS_API_KEY for AI features
python main.py                # reloads on code and .env changes
```

**Frontend** (Node 20.9+; Node 22 LTS recommended)

```bash
cd frontend
npm install
npm run dev                   # http://localhost:3000, proxies /api to :8000
```

Open http://localhost:3000 and create the first account, which becomes the supervisor. Then add your team from Profile → Team. To test on a phone on the same Wi-Fi, open `http://<your-computer-ip>:3000`. The microphone needs HTTPS or `localhost`, so for voice on a phone use a tunnel such as `ngrok http 3000`.

**Tests**

```bash
cd backend && venv/bin/python -m unittest -v
```

**Deploying (Netlify + Render):** see **[DEPLOY.md](DEPLOY.md)** for step-by-step instructions.

**Production build**

```bash
cd frontend
npm run build && npm start    # BACKEND_URL=http://host:8000 if the API is elsewhere (set it at build time)
```

Don't run `npm run build` while `npm run dev` is running: both write to `.next`. To check a build alongside the dev server, use `NEXT_DIST_DIR=.next-build npm run build`.

## Configuration

| Variable | Purpose |
| --- | --- |
| `GROQ_API_KEY` | AI translation for new sentences, voice input, and the BLEU/WER tools |
| `GROQ_TRANSLATION_MODEL` | Model for cache misses (default `openai/gpt-oss-120b`) |
| `ELEVENLABS_VOICE_FEMALE` / `ELEVENLABS_VOICE_MALE` | Voice IDs behind the Female / Male setting |
| `ELEVENLABS_API_KEY` | Natural voice (otherwise the phone's voice is used) |
| `IMMUNOBRIDGE_ENV` | `production` on a live server (hides API docs) |
| `IMMUNOBRIDGE_SESSION_DAYS` | Sign-in lifetime on a device (default 30) |
| `BACKEND_URL` (frontend) | Where the Next.js proxy sends `/api` (default `http://127.0.0.1:8000`) |

## API overview

All endpoints except `/api/health` and `/api/auth/{config,register,login}` require `Authorization: Bearer <token>`.

| Area | Endpoints |
| --- | --- |
| Auth | `GET /api/auth/config` · `POST /api/auth/register` (first account only) · `POST /api/auth/login` · `GET /api/auth/me` · `POST /api/auth/password` · `POST /api/auth/logout` · `POST /api/users/{id}/reset-password` · `GET/POST /api/users` · `PATCH /api/users/{id}` (supervisor) |
| Voices | `GET /api/voices/status` · `POST /api/voices/prepare` (supervisor) |
| Translation | `POST /api/translate` · `POST /api/transcribe` · `POST /api/tts` · `GET /api/history` |
| Phrasebook | `GET/POST /api/phrases` · `PUT/DELETE /api/phrases/{id}` · `POST /api/phrases/{id}/record-audio` · `POST /api/phrases/{id}/upload-audio` · `DELETE /api/phrases/{id}/audio` · `GET /api/phrases/topics` |
| Metrics | `GET /api/metrics` · `POST /api/metrics/bleu` · `POST /api/metrics/wer` (all supervisor) |

## Languages

See [DEFENCE.md](DEFENCE.md) for a demo script and likely examiner questions.

English and Hausa are fully supported, and Nigerian Pidgin is available for worker → household. Mada and Eggon are planned for v2.0, pending a speech corpus.
