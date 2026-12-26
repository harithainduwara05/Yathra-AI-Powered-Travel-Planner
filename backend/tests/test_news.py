"""Travel alerts from news feeds. No network: feeds and Gemini are replaced. Run from backend/:

    python -m unittest discover tests
"""

import io
import json
import os
import unittest
from datetime import datetime, timedelta, timezone
from unittest import mock

os.environ["DATABASE_URL"] = "sqlite://"  # in memory: never the real database
os.environ.setdefault("JWT_SECRET_KEY", "test-only-secret-key-at-least-32-chars")

from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app import news  # noqa: E402
from app.database import Base  # noqa: E402
from app.models import NewsItem  # noqa: E402

NOW = datetime.now(timezone.utc)


def story(title, excerpt="", hours_ago=1, url=None):
    return {"url": url or f"https://news.example/{abs(hash(title))}", "title": title, "excerpt": excerpt,
            "source": "Test News", "published_at": NOW - timedelta(hours=hours_ago)}


RSS = f"""<?xml version="1.0"?><rss><channel>
<item><title>Floods in &lt;b&gt;Galle&lt;/b&gt;</title><link>https://news.example/a</link>
<pubDate>{(NOW - timedelta(hours=2)).strftime('%a, %d %b %Y %H:%M:%S +0000')}</pubDate>
<description>&lt;p&gt;Roads under water near Galle.&lt;/p&gt;</description></item>
<item><title>Old story</title><link>https://news.example/b</link>
<pubDate>{(NOW - timedelta(days=9)).strftime('%a, %d %b %Y %H:%M:%S +0000')}</pubDate></item>
<item><title>No link</title><pubDate>{NOW.strftime('%a, %d %b %Y %H:%M:%S +0000')}</pubDate></item>
</channel></rss>""".encode()


class Response(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class NewsTests(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://")
        Base.metadata.create_all(engine)
        self.db = Session(engine)
        self.addCleanup(engine.dispose)
        self.addCleanup(self.db.close)
        news._next_refresh = 0.0
        news._gemini_down_until = 0.0

    # ---- Rules ----

    def test_rules_find_category_place_and_severity(self):
        r = news.classify_rules(story("Landslide warning for Badulla district after heavy rain"))
        self.assertTrue(r["relevant"])
        self.assertEqual(r["category"], "landslide")  # the more specific category wins over "heavy rain"
        self.assertIn("ella", r["destinations"])
        strike = news.classify_rules(story("Island-wide strike by railway unions tomorrow"))
        self.assertTrue(strike["nationwide"])
        curfew = news.classify_rules(story("Police curfew declared in Kandy"))
        self.assertEqual((curfew["severity"], curfew["destinations"]), ("high", ["kandy"]))

    def test_rules_skip_anniversaries_politics_and_foreign_news(self):
        for title in ("Sri Lanka marks 22 years since tsunami disaster",
                      "Stampede at charity event in Nigeria leaves 19 dead",
                      "Central Bank keeps interest rates unchanged"):
            self.assertFalse(news.classify_rules(story(title))["relevant"], title)

    def test_province_means_its_destinations(self):
        self.assertEqual(set(news.places_in("Heavy rain in Southern Province")), {"yala", "mirissa", "galle", "bentota"})
        self.assertEqual(news.places_in("Umbrella sales rise"), [])  # "ella" inside a word is not Ella

    # ---- Feeds ----

    def test_feed_parsing_cleans_html_and_skips_old_or_broken_items(self):
        with mock.patch("urllib.request.urlopen", return_value=Response(RSS)):
            items = news.read_feed("Test", "https://news.example/rss", NOW - timedelta(hours=72))
        self.assertEqual(len(items), 1)
        self.assertEqual((items[0]["title"], items[0]["excerpt"]), ("Floods in Galle", "Roads under water near Galle."))

    # ---- Gemini ----

    def test_gemini_answers_are_checked(self):
        answer = {"items": [
            {"i": 0, "relevant": True, "category": "weather", "severity": "extreme", "destinations": ["galle", "atlantis"],
             "nationwide": False, "advice": "Avoid coastal roads."},
            {"i": 1, "relevant": True, "category": "gossip", "severity": "high", "destinations": ["kandy"]},
            {"i": 7, "relevant": True, "category": "weather"},
        ]}
        body = {"candidates": [{"content": {"parts": [{"text": json.dumps(answer)}]}}]}
        with mock.patch("urllib.request.urlopen", return_value=Response(json.dumps(body).encode())):
            out = news.classify_gemini([story("a"), story("b")], "key", "model")
        self.assertEqual(out[0]["destinations"], ["galle"])
        self.assertEqual(out[0]["severity"], "medium")  # unknown severity becomes medium
        self.assertFalse(out[1]["relevant"])  # unknown category is not an alert
        self.assertNotIn(7, out)

    def test_gemini_failure_falls_back_to_rules_and_backs_off(self):
        settings = mock.Mock(gemini_api_key="key", gemini_model="m")
        with mock.patch.object(news, "get_settings", return_value=settings), \
                mock.patch.object(news, "classify_gemini", side_effect=OSError("503")) as call:
            first = news.classify([story("Floods in Galle district")])
            news.classify([story("Floods in Galle district")])
        self.assertEqual(first[0]["classified_by"], "rules")
        self.assertEqual(call.call_count, 1)  # not asked again until the back-off ends

    # ---- Refresh and alerts ----

    def refresh(self, stories):
        settings = mock.Mock(gemini_api_key="", gemini_model="m")
        with mock.patch.object(news, "FEEDS", [("Test", "x")]), mock.patch.object(news, "read_feed", return_value=stories), \
                mock.patch.object(news, "get_settings", return_value=settings):
            news.refresh(self.db, force=True)

    def test_refresh_stores_each_story_once(self):
        s = [story("Floods in Galle district", url="https://news.example/1")]
        self.refresh(s)
        self.refresh(s)
        self.assertEqual(self.db.query(NewsItem).count(), 1)
        self.assertEqual(news.status()["sources"], [{"name": "Test", "ok": True}])

    def test_failed_feeds_are_tried_again_sooner(self):
        with mock.patch.object(news, "FEEDS", [("Test", "x")]), \
                mock.patch.object(news, "read_feed", side_effect=OSError("offline")) as read:
            news.refresh(self.db)
            news.refresh(self.db)  # within the retry wait: not read again
            self.assertEqual(news.status()["sources"], [{"name": "Test", "ok": False}])
            self.assertEqual(read.call_count, 1)
            self.assertLessEqual(news._next_refresh - news.time.time(), news.RETRY_SECONDS)

    def test_alerts_for_a_trip_and_the_rest(self):
        self.refresh([
            story("Floods in Galle district", url="https://news.example/1"),
            story("Curfew declared in Kandy", url="https://news.example/2", hours_ago=3),
            story("Island-wide bus strike today", url="https://news.example/3", hours_ago=2),
            story("Landslide in Ella", url="https://news.example/4", hours_ago=100),  # too old
        ])
        mine = news.alerts(self.db, ["kandy", "ella"])
        self.assertEqual([a["title"] for a in mine], ["Curfew declared in Kandy", "Island-wide bus strike today"])
        self.assertEqual([a["title"] for a in news.alerts(self.db, ["kandy", "ella"], others=True)], ["Floods in Galle district"])
        self.assertEqual(len(news.alerts(self.db)), 3)


if __name__ == "__main__":
    unittest.main()
