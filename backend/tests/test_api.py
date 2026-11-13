"""
API tests. They run against a throwaway database with the AI services stubbed,
so no API keys or network are needed:

    cd backend && venv/bin/python -m unittest -v
"""

import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

_tmp = Path(tempfile.mkdtemp(prefix="immunobridge-test-"))
os.environ.update(
    IMMUNOBRIDGE_DB=str(_tmp / "test.db"),
    IMMUNOBRIDGE_STATIC_DIR=str(_tmp / "static"),
    GROQ_API_KEY="test-key",
    ELEVENLABS_API_KEY="",
)

from fastapi.testclient import TestClient  # noqa: E402

from app import config, create_app  # noqa: E402

# `unittest discover` may import the `app` package before this module runs, in
# which case config was read from the real environment. Point it at the
# throwaway paths explicitly so a test run can never touch the real database.
config.DB_PATH = _tmp / "test.db"
config.STATIC_DIR = _tmp / "static"
config.AUDIO_DIR = config.STATIC_DIR / "audio"
config.GROQ_API_KEY = "test-key"
config.ELEVENLABS_API_KEY = None
from app.evaluation import corpus_bleu, word_errors  # noqa: E402
from app.seed_phrases import SEED_PHRASES  # noqa: E402
from app.services import groq_client  # noqa: E402

SEED_DOSE = "Please bring your child's immunization card for the next dose in four weeks."


def fake_llm(text, source, target, **context):
    return f"<{target}> {text}"


class ApiTestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(create_app()).__enter__()
        cls.boss = cls.register("amina", "Amina Bello")
        cls.worker = cls.register("musa", "Musa Ibrahim")

    @classmethod
    def tearDownClass(cls):
        cls.client.__exit__(None, None, None)

    _sessions: dict = {}

    @classmethod
    def register(cls, username, name):
        """Create each test account once per run. The first is the supervisor (set-up
        sign-up); everyone else is added by the supervisor and sets their own password."""
        if username in ApiTestCase._sessions:
            return ApiTestCase._sessions[username]
        if not ApiTestCase._sessions:
            res = cls.client.post("/api/auth/register", json={
                "full_name": name, "username": username, "password": "correct-horse", "facility": "Keffi PHC",
            })
            assert res.status_code == 201, res.text
            token = res.json()["token"]
        else:
            boss = next(iter(ApiTestCase._sessions.values()))
            res = cls.client.post("/api/users", headers=boss, json={
                "full_name": name, "username": username, "password": "temporary-1", "role": "worker"})
            assert res.status_code == 201, res.text
            token = cls.client.post("/api/auth/login", json={"username": username, "password": "temporary-1"}).json()["token"]
            res = cls.client.post("/api/auth/password", headers={"Authorization": f"Bearer {token}"},
                                  json={"current_password": "temporary-1", "new_password": "correct-horse"})
            assert res.status_code == 200, res.text
            token = res.json()["token"]
        headers = {"Authorization": f"Bearer {token}"}
        ApiTestCase._sessions[username] = headers
        return headers

    def translate(self, text, source="en", target="ha", headers=None):
        mode = "worker_to_household" if source == "en" else "household_to_worker"
        res = self.client.post("/api/translate", headers=headers or self.worker,
                               json={"text": text, "source_lang": source, "target_lang": target, "mode": mode})
        self.assertEqual(res.status_code, 200, res.text)
        return res.json()

    def phrases(self):
        return self.client.get("/api/phrases", headers=self.worker).json()["phrases"]


class AuthTests(ApiTestCase):
    def test_first_account_is_supervisor_and_later_ones_are_workers(self):
        self.assertEqual(self.client.get("/api/auth/me", headers=self.boss).json()["role"], "supervisor")
        self.assertEqual(self.client.get("/api/auth/me", headers=self.worker).json()["role"], "worker")

    def test_api_requires_sign_in(self):
        for method, path in [("get", "/api/phrases"), ("get", "/api/metrics"), ("post", "/api/translate")]:
            self.assertEqual(getattr(self.client, method)(path).status_code, 401, path)

    def test_login_logout(self):
        res = self.client.post("/api/auth/login", json={"username": "MUSA", "password": "correct-horse"})
        self.assertEqual(res.status_code, 200)
        headers = {"Authorization": f"Bearer {res.json()['token']}"}
        self.assertEqual(self.client.post("/api/auth/logout", headers=headers).status_code, 200)
        self.assertEqual(self.client.get("/api/auth/me", headers=headers).status_code, 401)

    def test_wrong_password_and_throttling(self):
        for _ in range(5):
            res = self.client.post("/api/auth/login", json={"username": "nobody", "password": "x"})
            self.assertEqual(res.status_code, 401)
        res = self.client.post("/api/auth/login", json={"username": "nobody", "password": "x"})
        self.assertEqual(res.status_code, 429)

    def test_duplicate_username_rejected(self):
        res = self.client.post("/api/users", headers=self.boss, json={
            "full_name": "Other", "username": "musa", "password": "another-pass"})
        self.assertEqual(res.status_code, 409)

    def test_self_sign_up_is_closed_after_the_first_account(self):
        self.assertFalse(self.client.get("/api/auth/config").json()["setup_required"])
        res = self.client.post("/api/auth/register", json={
            "full_name": "Stranger", "username": "stranger", "password": "long-enough"})
        self.assertEqual(res.status_code, 403)

    def test_security_headers(self):
        res = self.client.get("/api/health")
        self.assertEqual(res.headers["X-Content-Type-Options"], "nosniff")
        self.assertEqual(res.headers["X-Frame-Options"], "DENY")
        self.assertEqual(res.headers["Cache-Control"], "no-store")

    def test_password_is_not_stored_in_plain_text(self):
        from app.database import db
        with db() as conn:
            stored = conn.execute("SELECT password_hash FROM users WHERE username='musa'").fetchone()[0]
        self.assertTrue(stored.startswith("scrypt$"))
        self.assertNotIn("correct-horse", stored)


class TranslationTests(ApiTestCase):
    def setUp(self):
        patcher = mock.patch.object(groq_client, "translate", side_effect=fake_llm)
        self.llm = patcher.start()
        self.addCleanup(patcher.stop)

    def test_seed_phrase_is_a_cache_hit(self):
        result = self.translate(SEED_DOSE)
        self.assertTrue(result["cache_hit"])
        self.assertIn("sati hudu", result["translated_text"])
        self.llm.assert_not_called()

    def test_different_number_is_never_matched(self):
        result = self.translate(SEED_DOSE.replace("four", "two"))
        self.assertFalse(result["cache_hit"])
        self.assertIn("two weeks", result["translated_text"])

    def test_negation_flip_is_never_matched(self):
        self.assertFalse(self.translate("Do apply herbs and rub the injection site.")["cache_hit"])

    def test_different_time_unit_or_severity_is_never_matched(self):
        self.assertFalse(self.translate(SEED_DOSE.replace("four weeks", "four days"))["cache_hit"])
        mild = "Your child may experience a mild fever after the injection, which is completely normal."
        self.assertFalse(self.translate(mild.replace("mild", "high"))["cache_hit"])
        arm = "The measles vaccine is given as an injection in the arm."
        self.assertFalse(self.translate(arm.replace("arm", "thigh"))["cache_hit"])

    def test_small_spelling_slip_and_filler_words_still_hit(self):
        self.assertTrue(self.translate("May we vacinate your child today")["cache_hit"])
        self.assertTrue(self.translate("Please, may we vaccinate your child today?")["cache_hit"])

    def test_punctuation_and_case_variants_still_hit(self):
        variant = "please bring your childs immunization card for the next dose in four weeks"
        self.assertTrue(self.translate(variant)["cache_hit"])

    def test_pidgin_comes_from_the_pidgin_column(self):
        result = self.translate(SEED_DOSE, target="pcm")
        self.assertTrue(result["cache_hit"])
        self.assertTrue(result["translated_text"].startswith("Abeg"))

    def test_household_reply_translates_to_english(self):
        result = self.translate("Mun gode sosai, yaushe za ku dawo?", source="ha", target="en")
        self.assertTrue(result["cache_hit"])
        self.assertEqual(result["translated_text"], "Thank you very much, when will you return?")
        self.assertIsNone(result["audio_url"])  # Hausa recording must not play for English

    def test_cache_miss_is_learned_unverified(self):
        self.translate("Where is the nearest clinic?", target="pcm")
        row = next(p for p in self.phrases() if p["english"] == "Where is the nearest clinic?")
        self.assertEqual(row["pidgin"], "<pcm> Where is the nearest clinic?")
        self.assertIsNone(row["hausa"])
        self.assertEqual((row["is_verified"], row["origin"], row["topic"]), (0, "ai", "learned"))
        # Hausa was never stored for this row, so asking for Hausa is a miss, not a wrong-language hit.
        self.assertFalse(self.translate("Where is the nearest clinic?")["cache_hit"])

    def test_ai_is_grounded_in_terms_and_reviewed_examples(self):
        self.translate("Has your baby had the measles vaccine and polio drops?")
        context = self.llm.call_args.kwargs
        self.assertIn(("measles", "bakon dauro"), context["glossary"])
        self.assertIn(("polio", "shan inna"), context["glossary"])
        self.assertTrue(context["examples"])
        self.assertTrue(all(len(pair) == 2 for pair in context["examples"]))

    def test_ai_answer_reports_model_and_learning(self):
        result = self.translate("Please sit on the bench outside.")
        self.assertTrue(result["learned"])
        self.assertTrue(result["model"])
        self.assertTrue(self.translate("Please sit on the bench outside.")["cache_hit"])

    def test_offline_unknown_sentence_is_unavailable_and_not_cached(self):
        self.llm.side_effect = lambda *a, **kw: None
        before = len(self.phrases())
        result = self.translate("Is the clinic open on Sunday for the measles shot?")
        self.assertTrue(result["unavailable"])
        self.assertEqual(result["translated_text"], "")
        self.assertEqual(len(self.phrases()), before)

    def test_offline_single_term_and_no_partial_sentences(self):
        self.llm.side_effect = lambda *a, **kw: None
        self.assertEqual(self.translate("Fever")["translated_text"], "zazzabi")
        self.assertTrue(self.translate("my child has fever and cough")["unavailable"])

    def test_history_is_per_user(self):
        self.translate(SEED_DOSE, headers=self.boss)
        mine = self.client.get("/api/history", headers=self.boss).json()
        self.assertTrue(mine)
        theirs = self.client.get("/api/history", headers=self.worker).json()
        self.assertFalse({r["id"] for r in mine} & {r["id"] for r in theirs})


class PhrasebookTests(ApiTestCase):
    def test_seed_library_is_loaded_with_topics(self):
        phrases = self.phrases()
        self.assertGreaterEqual(len(phrases), len(SEED_PHRASES))
        self.assertTrue(all(p["topic"] for p in phrases))
        reviewed = {s.english for s in SEED_PHRASES if s.verified}
        self.assertTrue(all(p["is_verified"] for p in phrases if p["english"] in reviewed))
        # draft seeds start unverified (another test may have verified one since)
        drafts = [p for p in phrases if p["origin"] == "seed" and p["english"] not in reviewed]
        self.assertGreater(sum(1 for p in drafts if not p["is_verified"]), len(drafts) - 3)

    def test_only_reviewers_verify_and_only_supervisors_delete(self):
        phrase = next(p for p in self.phrases() if not p["is_verified"])
        url = f"/api/phrases/{phrase['id']}"
        self.assertEqual(self.client.put(url, headers=self.worker, json={"is_verified": True}).status_code, 403)
        self.assertEqual(self.client.delete(url, headers=self.worker).status_code, 403)
        self.assertEqual(self.client.put(url, headers=self.boss, json={"is_verified": True}).json()["is_verified"], 1)

    def test_worker_edit_sends_phrase_back_to_review(self):
        phrase = next(p for p in self.phrases() if p["is_verified"])
        res = self.client.put(f"/api/phrases/{phrase['id']}", headers=self.worker, json={"pidgin": "Updated pidgin"})
        self.assertEqual(res.json()["is_verified"], 0)
        self.client.put(f"/api/phrases/{phrase['id']}", headers=self.boss, json={"is_verified": True})

    def test_create_phrase(self):
        body = {"english": "Open your mouth, please.", "hausa": "Don Allah ku bude baki.", "topic": "vaccines"}
        created = self.client.post("/api/phrases", headers=self.worker, json=body).json()
        self.assertEqual((created["origin"], created["is_verified"]), ("manual", 0))
        bad = self.client.post("/api/phrases", headers=self.worker, json={**body, "topic": "nonsense"})
        self.assertEqual(bad.status_code, 422)

    def test_audio_upload_is_hardened(self):
        phrase = self.phrases()[0]
        url = f"/api/phrases/{phrase['id']}/upload-audio"
        res = self.client.post(url, headers=self.worker, files={"file": ("x.html", b"<script>", "text/html")})
        self.assertTrue(res.json()["audio_url"].endswith(".webm"))
        big = b"0" * (config.MAX_AUDIO_BYTES + 1)
        res = self.client.post(url, headers=self.worker, files={"file": ("a.webm", big, "audio/webm")})
        self.assertEqual(res.status_code, 413)

    def test_replacing_audio_removes_the_old_file(self):
        phrase = self.phrases()[1]
        url = f"/api/phrases/{phrase['id']}/record-audio"
        first = self.client.post(url, headers=self.worker, files={"file": ("a.webm", b"one", "audio/webm")}).json()
        second = self.client.post(url, headers=self.worker, files={"file": ("b.webm", b"two", "audio/webm")}).json()
        self.assertFalse((config.AUDIO_DIR / Path(first["audio_url"]).name).exists())
        self.assertTrue((config.AUDIO_DIR / Path(second["audio_url"]).name).exists())

    def test_tts_is_generated_once_then_served_from_cache(self):
        phrase = next(p for p in self.phrases() if not p["audio_url"] and p["hausa"])
        fake_sdk = mock.MagicMock()
        fake_sdk.return_value.text_to_speech.convert.return_value = b"ID3-fake-mp3"
        body = {"text": phrase["hausa"], "language": "ha", "voice": "male"}
        with mock.patch.object(config, "ELEVENLABS_API_KEY", "test"), \
             mock.patch.dict(config.ELEVENLABS_VOICES, {"female": "friend-id", "male": "nafiu-id"}), \
             mock.patch.dict("sys.modules", {"elevenlabs": mock.MagicMock(ElevenLabs=fake_sdk)}):
            first = self.client.post("/api/tts", headers=self.worker, json=body).json()
            second = self.client.post("/api/tts", headers=self.worker, json=body).json()
            female = self.client.post("/api/tts", headers=self.worker, json={**body, "voice": "female"}).json()
        self.assertEqual(fake_sdk.return_value.text_to_speech.convert.call_count, 2)  # male once, female once
        self.assertEqual((first["cached"], second["cached"]), (False, True))
        self.assertEqual(first["audio_url"], second["audio_url"])
        self.assertNotEqual(first["audio_url"], female["audio_url"])
        # generated speech is never shown as a native human recording
        again = next(p for p in self.phrases() if p["id"] == phrase["id"])
        self.assertIsNone(again["audio_url"])
        stats = self.client.get("/api/metrics", headers=self.boss).json()
        self.assertEqual((stats["tts_cached_clips"], stats["tts_cache_hits"]), (2, 1))

    def test_english_never_uses_paid_voice(self):
        fake_sdk = mock.MagicMock()
        with mock.patch.object(config, "ELEVENLABS_API_KEY", "test"), \
             mock.patch.dict("sys.modules", {"elevenlabs": mock.MagicMock(ElevenLabs=fake_sdk)}):
            res = self.client.post("/api/tts", headers=self.worker, json={"text": "Hello there", "language": "en"}).json()
        self.assertEqual(res["fallback"], "browser_tts")
        fake_sdk.return_value.text_to_speech.convert.assert_not_called()

    def test_missing_female_voice_uses_the_male_voice(self):
        from app.services import speech
        with mock.patch.dict(config.ELEVENLABS_VOICES, {"female": None, "male": "nafiu-id"}):
            self.assertEqual(speech.voice_id("female"), "nafiu-id")
        with mock.patch.dict(config.ELEVENLABS_VOICES, {"female": "friend-id", "male": "nafiu-id"}):
            self.assertEqual(speech.voice_id("female"), "friend-id")


class TeamTests(ApiTestCase):
    def add(self, username, role):
        res = self.client.post("/api/users", headers=self.boss, json={
            "full_name": f"Test {username}", "username": username, "password": "temporary-pass", "role": role})
        self.assertEqual(res.status_code, 201, res.text)
        login = self.client.post("/api/auth/login", json={"username": username, "password": "temporary-pass"})
        temp = {"Authorization": f"Bearer {login.json()['token']}"}
        changed = self.client.post("/api/auth/password", headers=temp,
                                   json={"current_password": "temporary-pass", "new_password": "my-own-pass"})
        self.assertEqual(changed.status_code, 200, changed.text)
        return res.json(), {"Authorization": f"Bearer {changed.json()['token']}"}

    def test_temporary_password_must_be_changed_before_using_the_app(self):
        self.client.post("/api/users", headers=self.boss, json={
            "full_name": "New Nurse", "username": "newnurse", "password": "temporary-pass", "role": "worker"})
        login = self.client.post("/api/auth/login", json={"username": "newnurse", "password": "temporary-pass"}).json()
        self.assertTrue(login["user"]["must_change_password"])
        temp = {"Authorization": f"Bearer {login['token']}"}
        self.assertEqual(self.client.get("/api/phrases", headers=temp).status_code, 403)
        self.assertEqual(self.client.get("/api/auth/me", headers=temp).status_code, 200)
        wrong = self.client.post("/api/auth/password", headers=temp, json={"current_password": "nope", "new_password": "my-own-pass"})
        self.assertEqual(wrong.status_code, 400)
        ok = self.client.post("/api/auth/password", headers=temp,
                              json={"current_password": "temporary-pass", "new_password": "my-own-pass"}).json()
        self.assertFalse(ok["user"]["must_change_password"])
        fresh = {"Authorization": f"Bearer {ok['token']}"}
        self.assertEqual(self.client.get("/api/phrases", headers=fresh).status_code, 200)
        self.assertEqual(self.client.get("/api/auth/me", headers=temp).status_code, 401)  # old token revoked

    def test_supervisor_resets_a_forgotten_password(self):
        member, headers = self.add("forgetful", "worker")
        res = self.client.post(f"/api/users/{member['id']}/reset-password", headers=self.boss, json={"password": "fresh-temp-1"})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(self.client.get("/api/auth/me", headers=headers).status_code, 401)
        login = self.client.post("/api/auth/login", json={"username": "forgetful", "password": "fresh-temp-1"}).json()
        self.assertTrue(login["user"]["must_change_password"])

    def test_supervisor_adds_a_reviewer_who_can_check_but_not_delete(self):
        member, headers = self.add("hauwa", "reviewer")
        self.assertEqual(member["role"], "reviewer")
        phrase = next(p for p in self.phrases() if not p["is_verified"])
        url = f"/api/phrases/{phrase['id']}"
        fixed = self.client.put(url, headers=headers, json={"hausa": phrase["hausa"] + " ", "is_verified": True}).json()
        self.assertEqual(fixed["is_verified"], 1)
        self.assertEqual(self.client.delete(url, headers=headers).status_code, 403)
        self.assertEqual(self.client.get("/api/users", headers=headers).status_code, 403)
        self.assertEqual(self.client.get("/api/metrics", headers=headers).status_code, 403)

    def test_workers_cannot_manage_the_team(self):
        res = self.client.post("/api/users", headers=self.worker, json={
            "full_name": "Sneaky", "username": "sneaky", "password": "temporary-pass", "role": "supervisor"})
        self.assertEqual(res.status_code, 403)

    def test_switching_off_an_account_signs_them_out(self):
        member, headers = self.add("leaver", "worker")
        res = self.client.patch(f"/api/users/{member['id']}", headers=self.boss, json={"is_active": False})
        self.assertFalse(res.json()["is_active"])
        self.assertEqual(self.client.get("/api/auth/me", headers=headers).status_code, 401)
        again = self.client.post("/api/auth/login", json={"username": "leaver", "password": "my-own-pass"})
        self.assertEqual(again.status_code, 401)

    def test_supervisor_cannot_lock_themselves_out(self):
        me = self.client.get("/api/auth/me", headers=self.boss).json()
        res = self.client.patch(f"/api/users/{me['id']}", headers=self.boss, json={"role": "worker"})
        self.assertEqual(res.status_code, 400)

    def test_old_admin_role_is_migrated(self):
        from app.database import db, init_db
        with db() as conn:
            conn.execute("UPDATE users SET role = 'admin' WHERE username = 'amina'")
        init_db()
        self.assertEqual(self.client.get("/api/auth/me", headers=self.boss).json()["role"], "supervisor")


class VoiceTests(ApiTestCase):
    def test_prepare_voices_in_batches(self):
        fake_sdk = mock.MagicMock()
        fake_sdk.return_value.text_to_speech.convert.return_value = b"ID3-fake"
        with mock.patch.object(config, "ELEVENLABS_API_KEY", "test"), \
             mock.patch.dict("sys.modules", {"elevenlabs": mock.MagicMock(ElevenLabs=fake_sdk)}):
            status = self.client.get("/api/voices/status?voice=male", headers=self.boss).json()
            self.assertGreater(status["total"], 0)
            first = self.client.post("/api/voices/prepare?voice=male&limit=2", headers=self.boss).json()
            self.assertEqual(first["ready"], status["ready"] + 2)
            calls = fake_sdk.return_value.text_to_speech.convert.call_count
            # status does not call ElevenLabs or count as a cache hit
            self.client.get("/api/voices/status?voice=male", headers=self.boss)
            self.assertEqual(fake_sdk.return_value.text_to_speech.convert.call_count, calls)
        self.assertEqual(self.client.post("/api/voices/prepare", headers=self.worker).status_code, 403)

    def test_manifest_lists_saved_clips_for_offline_and_never_generates(self):
        fake_sdk = mock.MagicMock()
        fake_sdk.return_value.text_to_speech.convert.return_value = b"ID3-fake"
        with mock.patch.object(config, "ELEVENLABS_API_KEY", "test"), \
             mock.patch.dict(config.ELEVENLABS_VOICES, {"female": None, "male": "nafiu-id"}), \
             mock.patch.dict("sys.modules", {"elevenlabs": mock.MagicMock(ElevenLabs=fake_sdk)}):
            before = self.client.get("/api/voices/manifest?voice=male", headers=self.worker).json()
            calls = fake_sdk.return_value.text_to_speech.convert.call_count
            self.client.post("/api/voices/prepare?voice=male&limit=2", headers=self.boss)
            after = self.client.get("/api/voices/manifest?voice=male", headers=self.worker).json()
            # unchecked phrases are prepared too (no gaps that would need a fallback voice)
            status = self.client.get("/api/voices/status?voice=male", headers=self.boss).json()
            # the female voice is not set, so it resolves to the same Nafiu clips
            female = self.client.get("/api/voices/manifest?voice=female", headers=self.worker).json()
        self.assertEqual(len(after["items"]), len(before["items"]) + 2)
        self.assertEqual(after["missing"], before["missing"] - 2)
        self.assertEqual(fake_sdk.return_value.text_to_speech.convert.call_count, calls + 2)
        self.assertGreater(status["total"], 30)
        self.assertEqual(len(female["items"]), len(after["items"]))
        self.assertTrue(all(i["url"].startswith("/static/audio/") for i in after["items"]))


class MetricsTests(ApiTestCase):
    def test_metrics_and_evaluations_are_supervisor_only(self):
        self.assertEqual(self.client.get("/api/metrics", headers=self.worker).status_code, 403)
        self.assertEqual(self.client.post("/api/metrics/bleu", headers=self.worker).status_code, 403)

    def test_bleu_run_is_stored(self):
        self.assertIsNone(self.client.get("/api/metrics", headers=self.boss).json()["bleu_score"])
        calls = []

        def llm(text, source, target, **context):
            calls.append(context)
            return "kawo katin rigakafin"

        with mock.patch.object(groq_client, "translate", side_effect=llm):
            res = self.client.post("/api/metrics/bleu", headers=self.boss)
        self.assertEqual(res.status_code, 200, res.text)
        self.assertIn("bleu_plain", res.json())
        # leave-one-out: the reference sentence is never among its own examples
        from app.database import db
        with db() as conn:
            refs = {r[0] for r in conn.execute("SELECT hausa FROM phrases WHERE is_verified=1 AND direction='en_to_ha'")}
        grounded = [c for c in calls if c]
        self.assertTrue(grounded)
        for c in grounded:
            self.assertLess(len({t for _, t in c.get("examples", [])} & refs), len(refs))
        data = self.client.get("/api/metrics", headers=self.boss).json()
        self.assertIsNotNone(data["bleu_score"])
        self.assertEqual(data["bleu_sentences"], res.json()["sentences"])

    def test_wer_run_is_stored(self):
        self.assertIsNone(self.client.get("/api/metrics", headers=self.boss).json()["word_error_rate"])
        with mock.patch.object(groq_client, "transcribe", return_value="mun gode sosai"):
            res = self.client.post("/api/metrics/wer", headers=self.boss,
                                   data={"reference": "Mun gode sosai, yaushe za ku dawo?", "language": "ha"},
                                   files={"file": ("s.webm", b"audio", "audio/webm")})
        # reference has 7 words, the transcript is missing the last 4
        self.assertEqual((res.json()["errors"], res.json()["words"]), (4, 7))


class EvaluationMathTests(unittest.TestCase):
    def test_bleu(self):
        self.assertAlmostEqual(corpus_bleu(["a b c d e f"], ["a b c d e f"]), 1.0)
        self.assertEqual(corpus_bleu(["a b c d e f"], ["x y z"]), 0.0)

    def test_wer(self):
        self.assertEqual(word_errors("the cat sat", "the cat sat"), (0, 3))
        self.assertEqual(word_errors("the cat sat", "the dog sat on"), (2, 3))


if __name__ == "__main__":
    unittest.main()
