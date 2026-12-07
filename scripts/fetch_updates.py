#!/usr/bin/env python3
"""Fetch official government RSS feeds and publish a deduplicated JSON feed."""
import hashlib
import json
import os
import re
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "updates.json"
FEEDS = [
    ("PIB Hindi", "https://pib.gov.in/RssMain.aspx?ModId=6&Lang=2&Regid=3"),
    ("PIB English", "https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=1"),
]
KEYWORDS = {
    "jobs": ["recruitment", "vacancy", "vacancies", "भर्ती", "रिक्ति", "रोजगार", "job"],
    "results": ["result", "परिणाम", "मेरिट", "merit list"],
    "admit-card": ["admit card", "hall ticket", "प्रवेश पत्र"],
    "schemes": ["scheme", "yojana", "योजना", "scholarship", "छात्रवृत्ति"],
}
def text_of(node, names):
    for name in names:
        el = node.find(name)
        if el is not None and el.text:
            return el.text.strip()
    return ""
def category_for(title, description):
    hay = (title + " " + description).lower()
    for category, words in KEYWORDS.items():
        if any(word in hay for word in words):
            return category
    return "news"
def parse_date(value):
    if not value:
        return datetime.now(timezone.utc).isoformat()
    try:
        dt = parsedate_to_datetime(value)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).isoformat()
    except Exception:
        return value
def fetch_feed(name, url):
    req = urllib.request.Request(url, headers={"User-Agent":"MarwarComputerUpdates/1.0 (official-feed-reader)"})
    with urllib.request.urlopen(req, timeout=25) as response:
        raw = response.read()
    root = ET.fromstring(raw)
    entries = root.findall(".//item")
    if not entries:
        entries = root.findall(".//{http://www.w3.org/2005/Atom}entry")
    found = []
    for entry in entries:
        title = text_of(entry, ["title", "{http://www.w3.org/2005/Atom}title"])
        link = text_of(entry, ["link"])
        if not link:
            atom_link = entry.find("{http://www.w3.org/2005/Atom}link")
            if atom_link is not None:
                link = atom_link.attrib.get("href", "")
        desc = text_of(entry, ["description", "summary", "{http://www.w3.org/2005/Atom}summary"])
        pub = text_of(entry, ["pubDate", "published", "updated", "{http://www.w3.org/2005/Atom}published", "{http://www.w3.org/2005/Atom}updated"])
        if not title or not link or not link.startswith("https://"):
            continue
        clean_desc = re.sub(r"<[^>]+>", " ", desc)
        clean_desc = re.sub(r"\s+", " ", clean_desc).strip()[:450]
        uid = hashlib.sha256((link.strip()).encode("utf-8")).hexdigest()[:20]
        found.append({"id":uid,"title":title[:240],"summary":clean_desc,"url":link,"source":name,"category":category_for(title,clean_desc),"publishedAt":parse_date(pub),"kind":"automatic"})
    return found

def main():
    previous = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {"items":[]}
    manual = [x for x in previous.get("items",[]) if x.get("kind") == "manual"]
    automatic = {}
    errors = []
    for name,url in FEEDS:
        try:
            for item in fetch_feed(name,url):
                automatic[item["id"]] = item
        except Exception as exc:
            errors.append(f"{name}: {type(exc).__name__}: {exc}")
    old_auto = {x.get("id"):x for x in previous.get("items",[]) if x.get("kind") != "manual"}
    # Keep previously fetched entries if a feed is temporarily unavailable.
    for key,value in old_auto.items():
        automatic.setdefault(key,value)
    items = manual + list(automatic.values())
    items.sort(key=lambda x: x.get("publishedAt",""), reverse=True)
    payload = {
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        "items": items[:250],
        "sources": [{"name":name,"url":url} for name,url in FEEDS],
        "feedErrors": errors
    }
    OUT.parent.mkdir(parents=True,exist_ok=True)
    OUT.write_text(json.dumps(payload,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(f"Published {len(items[:250])} items; feed errors: {len(errors)}")
    if errors:
        print("\n".join(errors))
if __name__ == "__main__":
    main()
