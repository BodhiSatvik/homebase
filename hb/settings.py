"""How Homebase looks and what it shows. Every value is checked against a list, so a bad one never reaches the page."""
import re

DEFAULTS = {"scene": "lake", "light": "clock", "colour": "light", "accent": "auto", "type": "york",
            "motion": "full", "list": "beside", "hidden": [], "calendars": None, "addTo": None, "tidy": False}
CHOICES = {
    "scene": ["lake", "ink", "trail"],
    "light": ["clock", "dawn", "day", "dusk", "night"],
    "colour": ["light", "mac", "mist", "paper", "sage", "rose", "graphite", "night", "pine", "plum"],
    "type": ["york", "iowan", "avenir"],
    "motion": ["full", "calm"],
    "list": ["beside", "below"],
}
HEX = re.compile(r"#[0-9a-f]{6}")
texts = lambda v: isinstance(v, list) and all(isinstance(x, str) for x in v)
CHECKS = {
    "accent": lambda v: v == "auto" or bool(HEX.fullmatch(str(v))),
    "hidden": texts,
    "calendars": lambda v: v is None or texts(v),  # None: nothing is chosen yet
    "addTo": lambda v: v is None or isinstance(v, str),
    "tidy": lambda v: isinstance(v, bool),  # the daily run of tidy.py
}


def fits(k, v):
    return v in CHOICES[k] if k in CHOICES else k in CHECKS and CHECKS[k](v)


def read(store):
    """A value this version doesn't know is left out here and stays in the file, for the version that wrote it."""
    return {**DEFAULTS, **{k: v for k, v in store.read("settings.json", {}, dict).items() if fits(k, v)}}


def change(store, new):
    for k, v in new.items():
        if not fits(k, v):
            raise ValueError(f"{k} can’t be that")
    with store.lock:
        store.write("settings.json", {**store.read("settings.json", {}, dict), **new})
    return read(store)
