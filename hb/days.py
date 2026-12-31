"""What day it is, and when the sun is up."""
import datetime as dt
import functools
import math
import os
import re
from pathlib import Path

ZONES = Path("/usr/share/zoneinfo")


def now():
    return dt.datetime.now().astimezone()


def today():
    return now().date()


def parse(text):
    """A day the page sent, or ValueError."""
    if not isinstance(text, str):
        raise ValueError("day must be text")
    return dt.date.fromisoformat(text)


def maybe(value):
    """The day in one of the user's files, or None for anything that isn't one."""
    try:
        return parse(value)
    except ValueError:
        return None


def moment(value):
    """The time in one of the user's files or in another program's answer, with its offset, or None for anything that isn't one."""
    try:
        at = dt.datetime.fromisoformat(re.sub("Z$", "+00:00", value))  # Python 3.9 can't read the Z
    except (TypeError, ValueError):
        return None
    return at if at.tzinfo else None


def place(said=None, link=Path("/etc/localtime")):
    """(latitude, longitude) for the sun: what local/config.json says, or else the city that this Mac's time zone is named after. Nobody is asked, and a few hundred miles move the sun by minutes.
    A zone that is no city's, such as GMT, has the longitude of its clock. The latitude ends short of the polar circles, as the sunrise formula does."""
    try:
        lat, lon = said or _city(os.environ.get("TZ", "").lstrip(":") or os.readlink(link).split("zoneinfo/")[-1])
    except (OSError, ValueError, LookupError):
        lat, lon = 40, now().utcoffset().total_seconds() / 240
    return max(-65.9, min(65.9, lat)), lon


@functools.lru_cache(maxsize=None)
def _city(zone):
    """Where the Mac's own list of time zones has this one. A second name of one, such as America/Buenos_Aires, isn't in it, but its file says the same as that of the first."""
    cities = {name: at for _, at, name, *_ in (line.split("\t") for line in (ZONES / "zone.tab").read_text().splitlines() if not line.startswith("#"))}
    if zone not in cities:
        same = (ZONES / zone).read_bytes()
        zone = next((name for name in cities if (ZONES / name).read_bytes() == same), None)
    degrees = lambda sign, whole, minutes, seconds: (int(whole) + int(minutes) / 60 + int(seconds or 0) / 3600) * (-1 if sign == "-" else 1)
    at = re.fullmatch(r"([+-])(\d\d)(\d\d)(\d\d)?([+-])(\d{3})(\d\d)(\d\d)?", cities[zone]).groups()
    return degrees(*at[:4]), degrees(*at[4:])


def sun(day, lat, lon):
    """Sunrise and sunset as local "HH:MM", to within a few minutes (the sunrise equation)."""
    n = (day - dt.date(2000, 1, 1)).days + 0.0008
    noon = n - lon / 360
    m = math.radians((357.5291 + 0.98560028 * noon) % 360)
    centre = 1.9148 * math.sin(m) + 0.02 * math.sin(2 * m) + 0.0003 * math.sin(3 * m)
    ecliptic = math.radians((math.degrees(m) + centre + 180 + 102.9372) % 360)
    transit = 2451545.0 + noon + 0.0053 * math.sin(m) - 0.0069 * math.sin(2 * ecliptic)
    tilt = math.asin(math.sin(ecliptic) * math.sin(math.radians(23.44)))
    phi = math.radians(lat)
    cos_h = (math.sin(math.radians(-0.833)) - math.sin(phi) * math.sin(tilt)) / (math.cos(phi) * math.cos(tilt))
    half = math.degrees(math.acos(max(-1, min(1, cos_h)))) / 360
    clock = lambda julian: dt.datetime.fromtimestamp((julian - 2440587.5) * 86400).strftime("%H:%M")
    return {"rise": clock(transit - half), "set": clock(transit + half)}
