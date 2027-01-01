"""Slow AI must not stop the site (no database connection held, everyone gets a turn); 10 trip plans a day."""

import asyncio
import os
import tempfile
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import patch

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["SMTP_HOST"] = ""  # never send email from tests, whatever .env says
os.environ.setdefault("JWT_SECRET_KEY", "test-only-secret-key-at-least-32-chars")

from fastapi import HTTPException  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, event, select  # noqa: E402
from sqlalchemy.orm import Session, sessionmaker  # noqa: E402

from app import ai_pool, assistant, database, limits, main, news  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.database import Base  # noqa: E402
from app.dates import today  # noqa: E402
from app.models import PlanUsage, Trip, TripPlan, User  # noqa: E402
from app.planner import ai, google_places, places, routing, weather  # noqa: E402
from app.routers import chat, trips  # noqa: E402
from app.security import create_access_token  # noqa: E402

CLIMATE = weather.trip_weather


class AiLoadTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.engine = create_engine(f"sqlite:///{Path(folder.name, 'test.db').as_posix()}")
        self.addCleanup(self.engine.dispose)
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine, autoflush=False, expire_on_commit=False)
        self.addCleanup(self.db.close)
        self.user = User(full_name="Test User", email="a@example.com", hashed_password="x", role="traveller")
        self.db.add(self.user)
        self.db.commit()
        start = today() + timedelta(days=60)
        self.trip = Trip(user_id=self.user.id, title="T", start_city="colombo", destinations=["kandy"], start_date=start,
                         end_date=start + timedelta(days=1), travelers=2, budget_lkr=100000, interests=[],
                         transport="private_vehicle")
        self.db.add(self.trip)
        self.db.commit()

        self.settings = get_settings().model_copy(
            update={"gemini_api_key": "x", "google_maps_api_key": "", "plan_daily_limit": 3, "chat_daily_limit": 0})
        self.waits = []  # (outside service, database connections held while waiting for it)
        for where in (limits, assistant, news, trips, "app.planner.service"):
            self.swap(f"{where}.get_settings" if isinstance(where, str) else f"{where.__name__}.get_settings",
                      lambda: self.settings)
        self.swap("app.planner.ai.gemini_plan", self.outside("ai", lambda key, model, facts: ai.mock_plan(facts)))
        self.swap("app.planner.routing.candidate_routes", self.outside("routes", routing.candidate_routes))
        self.swap("app.planner.weather.trip_weather", self.outside("weather", self.fake_weather))
        self.swap("app.news.read_feed", self.outside("feeds", lambda name, url, since: []))
        self.swap("app.news._next_refresh", 0)

    def swap(self, target, new):
        p = patch(target, new)
        p.start()
        self.addCleanup(p.stop)

    def offline(self, *_, **__):
        raise OSError("offline")

    def fake_weather(self, slugs, start, end):
        with patch("urllib.request.urlopen", self.offline):
            return CLIMATE(slugs, start, end)

    def outside(self, name, answer):
        def call(*args, **kwargs):
            self.waits.append((name, self.engine.pool.checkedout()))
            return answer(*args, **kwargs)
        return call

    def plan(self):
        return trips.make_plan(self.trip.id, None, user=self.user, db=self.db)

    def code(self, fn):
        with self.assertRaises(HTTPException) as e:
            fn()
        return e.exception.status_code

    # ---- no connection is held while waiting ----

    def test_plan_waits_without_a_connection(self):
        self.plan()
        self.assertEqual({n for n, _ in self.waits}, {"ai", "routes", "weather", "feeds"})
        self.assertEqual([w for w in self.waits if w[1]], [])
        self.assertIsNotNone(self.db.get(TripPlan, self.trip.id))

    def test_chat_waits_without_a_connection(self):
        turns = [{"functionCall": {"name": "list_my_trips", "args": {}}},
                 {"functionCall": {"name": "get_travel_alerts", "args": {}}}, {"text": "Hello"}]
        answer = self.outside("chat", lambda *_: {"candidates": [{"content": {"parts": [turns.pop(0)]}}]})
        with patch.object(assistant, "_call_llm", answer):
            res = chat.answer(chat.ChatIn(message="hi"), user=self.user, db=self.db)
        self.assertEqual(res["reply"], "Hello")
        self.assertEqual([n for n, _ in self.waits], ["chat", "chat"] + ["feeds"] * len(news.FEEDS) + ["chat"])
        self.assertEqual([w for w in self.waits if w[1]], [])

    def test_news_sorting_waits_without_a_connection(self):
        story = {"title": "Landslide warning in Kandy", "excerpt": "", "source": "X", "url": "https://x.test/1",
                 "published_at": news.datetime.now(news.timezone.utc)}
        with patch.object(news, "read_feed", lambda *_: [dict(story)]), \
                patch.object(news, "classify_gemini", self.outside("sorting", self.offline)), \
                patch.object(news, "_gemini_down_until", 0):
            news.refresh(self.db, force=True)
        self.assertEqual(self.waits, [("sorting", 0)])
        self.assertEqual(self.db.scalar(select(news.NewsItem.title)), story["title"])

    def test_nearby_places_wait_without_a_connection(self):
        with patch.object(google_places, "nearby", self.outside("google", lambda *_: [])):
            places.nearby(self.db, self.trip, None, "key")
        self.assertTrue(self.waits)
        self.assertEqual([w for w in self.waits if w[1]], [])

    # ---- the line for AI work ----

    def line(self, threads, people, work, max_wait=5):
        """What each of these people gets when they all ask at once."""
        async def everyone():
            sessions = [Session(self.engine) for _ in range(people)]
            try:
                for s in sessions[:5]:
                    s.scalar(select(User.id))  # a login check used the connection just before
                return await asyncio.gather(*(ai_pool.run(s, lambda n=n: work(n)) for n, s in enumerate(sessions)),
                                            return_exceptions=True)
            finally:
                for s in sessions:
                    s.close()
        with ThreadPoolExecutor(threads) as pool, patch.object(ai_pool, "_pool", lambda: pool), \
                patch.object(ai_pool, "MAX_WAIT", max_wait):
            return asyncio.run(everyone())

    def test_everyone_is_served_in_order(self):
        started, held = [], []

        def work(n):
            started.append(n)
            held.append(self.engine.pool.checkedout())
            time.sleep(0.02)
            return n
        self.assertEqual(self.line(3, 30, work), list(range(30)))
        self.assertEqual(set(held), {0})
        self.assertEqual(sorted(started), list(range(30)))

    def test_too_long_in_line_says_so_without_starting(self):
        started = []

        def work(n):
            started.append(n)
            time.sleep(0.6)
            return n
        res = self.line(2, 4, work, max_wait=0.2)
        self.assertEqual(res[:2], [0, 1])  # work that did start is never cut off
        self.assertEqual([r.status_code for r in res[2:]], [503, 503])
        self.assertEqual(sorted(started), [0, 1])

    def test_errors_reach_the_right_person(self):
        def work(n):
            if n == 1:
                raise HTTPException(429, "used up")
            return n
        res = self.line(2, 3, work)
        self.assertEqual([res[0], res[1].status_code, res[2]], [0, 429, 2])

    def test_endpoints_use_the_line(self):
        with patch.object(assistant, "_call_llm", lambda *_: {"candidates": [{"content": {"parts": [{"text": "Hi"}]}}]}):
            self.assertEqual(asyncio.run(chat.chat(chat.ChatIn(message="hi"), user=self.user, db=self.db))["reply"], "Hi")
        self.assertEqual(asyncio.run(trips.plan(self.trip.id, None, user=self.user, db=self.db))["usage"]["left"], 2)

    def test_a_crowd_does_not_lock_up_the_server(self):
        """Login checks and pages at once: far more requests than threads and connections."""
        engine = create_engine(f"{self.engine.url}", pool_size=10, max_overflow=5, pool_timeout=4)
        self.addCleanup(engine.dispose)
        event.listen(engine, "before_cursor_execute", lambda *_: time.sleep(0.03))  # like a busy database
        headers = {"Authorization": f"Bearer {create_access_token(self.user)}"}
        slow = lambda *_: time.sleep(0.05) or {"candidates": [{"content": {"parts": [{"text": "Hi"}]}}]}  # noqa: E731
        with patch.object(database, "SessionLocal", sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)), \
                patch.object(main, "engine", engine), patch.object(assistant, "_call_llm", slow), \
                TestClient(main.app) as client, ThreadPoolExecutor(120) as people:
            pages = [people.submit(client.get, "/api/trips", headers=headers) for _ in range(60)]
            chats = [people.submit(client.post, "/api/chat", headers=headers, json={"message": "hi"}) for _ in range(60)]
            self.assertEqual({j.result().status_code for j in pages + chats}, {200})
        self.assertEqual(engine.pool.checkedout(), 0)
        self.assertEqual(database._places._value, database.REQUESTS)  # every place was given back

    # ---- plans a day ----

    def test_plans_stop_at_the_daily_limit(self):
        self.assertEqual(trips.plan_usage(user=self.user, db=self.db), {"limit": 3, "left": 3})
        self.assertEqual([self.plan()["usage"]["left"] for _ in range(3)], [2, 1, 0])
        asked = len(self.waits)
        self.assertEqual(self.code(self.plan), 429)
        self.assertEqual(len(self.waits), asked)  # nothing outside was asked
        self.assertIsNotNone(self.db.get(TripPlan, self.trip.id))  # the last plan stays
        with patch.object(limits, "today", lambda: date.today() + timedelta(days=2)):
            self.assertEqual(self.plan()["usage"]["left"], 2)

    def test_failed_plans_do_not_count(self):
        def missing(*_, **__):
            raise FileNotFoundError
        with patch.object(trips, "plan_trip", missing):
            self.assertEqual(self.code(self.plan), 503)
        self.assertEqual(self.db.scalar(select(PlanUsage.plans)), 0)

    def test_limit_can_be_switched_off(self):
        self.settings.plan_daily_limit = 0
        self.assertEqual([self.plan()["usage"]["left"] for _ in range(4)], [None] * 4)


if __name__ == "__main__":
    unittest.main()
