# Deploying ImmunoBridge

ImmunoBridge has two parts, and they go to two places:

| Part | What it is | Where | Why there |
| --- | --- | --- | --- |
| **API** (`backend/`) | Python FastAPI + SQLite database + saved voice clips | **Render** | Needs a server that keeps files on disk. Netlify can't run Python or keep a database. |
| **App** (`frontend/`) | Next.js website/PWA | **Netlify** | Free HTTPS, fast worldwide, made for Next.js. HTTPS is required for the microphone on phones. |

The app forwards every `/api/...` request to the API, so the phone only ever talks to your Netlify address.

**Cost:** Netlify is free for this size. Render's *Starter* instance plus a 1 GB disk is about US$7–8 per month. The disk is what keeps your phrasebook, accounts and voice clips safe across restarts. Render's free instances have no disk and would lose all data on every restart, so don't use them for this app.

---

## 0. Put the code on GitHub (once)

Both Netlify and Render deploy from a Git repository.

```bash
cd /home/omnilupin/Development/project
git init
git add .
git status            # check: NO .env, NO immunobridge.db, NO venv, NO node_modules, NO .docx
git commit -m "ImmunoBridge"
```

Create an **empty private** repository on github.com, then:

```bash
git remote add origin https://github.com/<you>/immunobridge.git
git branch -M main
git push -u origin main
```

> The included `.gitignore` keeps out your API keys (`.env`), the database, voice clips and your thesis `.docx`. If `git status` ever shows `.env`, stop and fix that before pushing.

---

## 1. Deploy the API on Render

1. Sign in at **render.com** with GitHub.
2. **New → Blueprint**, then pick your repository. Render reads [`render.yaml`](render.yaml) and proposes the service **immunobridge-api** with a 1 GB disk.
3. It asks for the secret values (they are never stored in Git):
   - `GROQ_API_KEY`: your Groq key
   - `ELEVENLABS_API_KEY`: your ElevenLabs key
   - `ELEVENLABS_VOICE_MALE`: the Nafiu voice ID
   - `ELEVENLABS_VOICE_FEMALE`: leave empty for now (the male voice is used), and add your friend's voice ID later
4. Click **Apply**. The first build takes a few minutes.
5. Copy the service address, e.g. `https://immunobridge-api.onrender.com`, and open
   `https://immunobridge-api.onrender.com/api/health`. You should see `"status":"healthy"` and `"groq_configured":true`.

Settings already in `render.yaml`: Python 3.12, production mode (API docs hidden), database and audio on the disk at `/var/data`, and a health check.

---

## 2. Deploy the app on Netlify

1. Sign in at **netlify.com** with GitHub, then **Add new site → Import an existing project**, and pick the repository.
2. Netlify reads [`netlify.toml`](netlify.toml): base directory `frontend`, build `npm ci && npm run build`, Node 22, and the Next.js runtime plugin. Don't change these.
3. Before the first deploy, open **Site configuration → Environment variables** and add:
   - `BACKEND_URL` = your Render address from step 1.5, with **no** trailing slash and **no** `/api`.
4. **Deploy.** When it finishes, open the `https://<name>.netlify.app` address.

> `BACKEND_URL` is read **at build time**. If you change it later, go to **Deploys → Trigger deploy → Clear cache and deploy site**.

---

## 3. First use on the live site

1. Open the Netlify address. On a brand-new server you'll see **Set up ImmunoBridge**: create **your** supervisor account. This only appears once.
2. **Profile → Team → Add a person** for your Hausa reviewer and health workers. Give each person the username and temporary password shown. They choose their own password at first sign-in.
3. Once phrases are checked: **Insights → Prepare voices**.
4. On each phone, open the site in Chrome/Safari, then **Add to Home screen**. It now opens like an app and keeps saved phrases for offline use.

Your local test data (accounts, checks, recordings) doesn't move to the live server; the live server starts with the 114 starter phrases. Do the real reviewing on the live site.

---

## Updating

Push to GitHub and both sites redeploy automatically:

```bash
git add . && git commit -m "Describe the change" && git push
```

Your data is safe: it lives on the Render disk, not in Git.

---

## Troubleshooting

| Problem | Fix |
| --- | --- |
| App loads but sign-in says "Cannot reach the server" | `BACKEND_URL` is missing or wrong on Netlify. Fix it, then **Clear cache and deploy**. Check that `<BACKEND_URL>/api/health` opens in a browser. |
| First request after a while is slow | Normal on a cold start; later requests are fast. |
| Microphone doesn't work on the phone | You must use the `https://` Netlify address. Also allow the microphone in the browser's site settings. |
| AI translation says unavailable | On Render → Environment, check `GROQ_API_KEY`, then **Manual Deploy → Restart**. |
| Hausa voice sounds wrong | Check `ELEVENLABS_MODEL_ID=eleven_v3` and the voice IDs on Render. |
| Netlify build fails at `npm ci` | `package.json` and `package-lock.json` disagree. Run `npm install` locally, commit both files, and push. |
| Everything was lost after a restart | The disk is missing, which happens on a free instance. Use the Starter plan with the disk from `render.yaml`. |

### Other hosts

- **API:** any host with a persistent disk works, such as Railway (add a volume) or Fly.io (add a volume). Set the same environment variables as in `render.yaml` and start with
  `uvicorn main:app --host 0.0.0.0 --port $PORT`.
- **App:** Vercel works the same way as Netlify. Set `BACKEND_URL` and use `frontend` as the root directory. For Docker or your own server, build with `NEXT_OUTPUT=standalone`.
