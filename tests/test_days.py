"""Where the sun is, and times as other programs write them."""
import datetime as dt
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from hb import days


class Place(unittest.TestCase):
    def setUp(self):
        env = mock.patch.dict(os.environ)
        env.start()
        self.addCleanup(env.stop)
        os.environ.pop("TZ", None)

    def zone(self, name):
        with tempfile.TemporaryDirectory() as folder:
            link = Path(folder) / "localtime"
            link.symlink_to(f"/var/db/timezone/zoneinfo/{name}")
            return days.place(link=link)

    def near(self, got, lat, lon):
        self.assertTrue(abs(got[0] - lat) < 1 and abs(got[1] - lon) < 1, got)

    def test_the_city_of_the_time_zone_even_by_its_other_name(self):
        self.near(self.zone("America/New_York"), 40.7, -74), self.near(self.zone("America/Argentina/Buenos_Aires"), -34.6, -58.4), self.near(self.zone("America/Buenos_Aires"), -34.6, -58.4), self.near(self.zone("Australia/Sydney"), -33.9, 151.2)

    def test_what_the_config_says_and_what_TZ_says_come_first(self):
        self.assertEqual(days.place([52.5, 13.4], Path("/nowhere")), (52.5, 13.4))
        for zone in ("Europe/Paris", ":Europe/Paris"):
            os.environ["TZ"] = zone
            self.near(days.place(link=Path("/nowhere")), 48.9, 2.3)

    def test_a_zone_without_a_city_or_no_zone_at_all_uses_the_clocks_longitude(self):
        clock = lambda hours: mock.patch.object(days, "now", lambda: dt.datetime(2026, 12, 15, 9, tzinfo=dt.timezone(dt.timedelta(hours=hours))))
        with clock(0):
            self.assertEqual((self.zone("Etc/UTC"), self.zone("Mars/Base")), ((40, 0), (40, 0)))
        with clock(-5), tempfile.TemporaryDirectory() as folder:
            (Path(folder) / "localtime").write_text("a file and no link")
            self.assertEqual((days.place(link=Path(folder) / "none"), days.place(link=Path(folder) / "localtime")), ((40, -75), (40, -75)))

    def test_near_the_poles_the_sun_still_rises(self):
        for said in ([78.2, 15.6], [-90, 0]):
            lat, lon = days.place(said)
            self.assertEqual((abs(lat), lon), (65.9, said[1]))
            for day in (dt.date(2026, 6, 21), dt.date(2026, 12, 21)):
                self.assertRegex(days.sun(day, lat, lon)["rise"], r"^\d\d:\d\d$")


class Moments(unittest.TestCase):
    def test_a_time_with_its_offset_or_a_z_and_nothing_else(self):
        at = dt.datetime(2026, 12, 15, 9, 30, tzinfo=dt.timezone.utc)
        for text in ("2026-12-15T09:30:00Z", "2026-12-15T09:30:00+00:00", "2026-12-15T04:30:00-05:00", "2026-12-15T09:30:00.000Z"):
            self.assertEqual(days.moment(text), at, text)
        for text in ("2026-12-15T09:30:00", "2026-12-15", "soon", "Z", "", None, 5):
            self.assertIsNone(days.moment(text), text)


if __name__ == "__main__":
    unittest.main()
