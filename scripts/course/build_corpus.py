"""
Build the FYSM 168 course corpus the examiner reads from.

    python3 -I scripts/course/build_corpus.py [COURSE_DIR]

Reads course/syllabus.json, pulls each reading's pages out of the course folder
(default ~/Desktop/TRINCOLL/FYSM, or $COURSE_DIR) and course-data/sources/,
OCRs scanned pages with macOS Vision (scripts/course/ocr.swift, cached), and
writes course-data/corpus.json: { readings: [{ id, pages: [{ label, text }] }] }.

course-data/ is gitignored: the corpus holds copyrighted course texts, so it
ships with a deploy (see README) but never goes into git.
"""
import hashlib
import html
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parents[2]
SYLLABUS = ROOT / "course" / "syllabus.json"
DATA = ROOT / "course-data"
SOURCES = DATA / "sources"
OCR_CACHE = DATA / "ocr-cache"
OUT = DATA / "corpus.json"
OCR_SWIFT = ROOT / "scripts" / "course" / "ocr.swift"
OCR_BIN = DATA / ".bin" / "ocr"

WOOTTON_OFFSET = 13  # PDF page index = printed page + 13 (checked on running headers)
MIN_TEXT_CHARS = 200  # a page with less extractable text than this is treated as a scan


def course_dir() -> Path:
    arg = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("COURSE_DIR")
    return Path(arg).expanduser() if arg else Path.home() / "Desktop" / "TRINCOLL" / "FYSM"


def resolve(course: Path, name: str) -> Path:
    if name == "wootton":
        hits = sorted(course.glob("David Wootton*.pdf"))
        if not hits:
            raise FileNotFoundError("Wootton PDF not found in the course folder")
        return hits[0]
    if name.startswith("@/"):
        return SOURCES / name[2:]
    return course / name


def clean(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("­", "")
    text = re.sub(r"-\n(?=[a-z])", "", text)  # re-join hyphenated line breaks
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


# ───────────── OCR (macOS Vision) ─────────────

def ocr_binary() -> Path:
    if not OCR_BIN.exists() or OCR_BIN.stat().st_mtime < OCR_SWIFT.stat().st_mtime:
        OCR_BIN.parent.mkdir(parents=True, exist_ok=True)
        print("  compiling OCR helper…", flush=True)
        subprocess.run(["swiftc", "-O", str(OCR_SWIFT), "-o", str(OCR_BIN)], check=True)
    return OCR_BIN


def ocr_pages(doc: pymupdf.Document, path: Path, indices: list[int]) -> dict[int, str]:
    OCR_CACHE.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha1(path.read_bytes()).hexdigest()[:16]
    out: dict[int, str] = {}
    todo: list[int] = []
    for i in indices:
        cached = OCR_CACHE / f"{digest}-{i}.txt"
        if cached.exists():
            out[i] = cached.read_text()
        else:
            todo.append(i)
    if todo:
        print(f"  OCR {len(todo)} page(s) of {path.name}…", flush=True)
        with tempfile.TemporaryDirectory() as tmp:
            for start in range(0, len(todo), 20):
                batch = todo[start : start + 20]
                images = []
                for i in batch:
                    img = Path(tmp) / f"p{i}.png"
                    doc[i].get_pixmap(dpi=200).save(str(img))
                    images.append(str(img))
                res = subprocess.run([str(ocr_binary()), *images], check=True, capture_output=True)
                for i, text in zip(batch, json.loads(res.stdout)):
                    (OCR_CACHE / f"{digest}-{i}.txt").write_text(text)
                    out[i] = text
    return out


# ───────────── Extractors ─────────────

def printed_label(text: str, fallback: str, prefix: str = "") -> str:
    """Sourcebook pages print their page number on the first or last line."""
    lines = [l.strip() for l in text.splitlines() if l.strip()]
    for l in lines[:2] + lines[-2:]:
        if re.fullmatch(r"\d{1,3}", l):
            return f"{prefix}p. {l}"
    return fallback


def pdf_pages(path: Path, indices: list[int], force_ocr: bool, label) -> list[dict]:
    doc = pymupdf.open(path)
    indices = [i for i in indices if 0 <= i < doc.page_count]
    texts = {i: doc[i].get_text() for i in indices}
    scanned = [i for i in indices if force_ocr or len(texts[i].strip()) < MIN_TEXT_CHARS]
    if scanned:
        texts.update(ocr_pages(doc, path, scanned))
    pages = []
    for i in indices:
        text = clean(texts[i])
        if text:
            pages.append({"label": label(i, text), "text": text})
    return pages


def kjv_books(path: Path, books: list[str]) -> list[dict]:
    raw = path.read_text(encoding="utf-8").replace("\r\n", "\n")
    titles = [
        "The First Book of Moses: Called Genesis",
        "The Second Book of Moses: Called Exodus",
        "The Third Book of Moses: Called Leviticus",
        "The Gospel According to Saint Luke",
        "The Gospel According to Saint John",
        "The Acts of the Apostles",
        "The Epistle of Paul the Apostle to the Romans",
    ]
    pages = []
    for book in books:
        # The contents list repeats each title; the book itself is the one followed by "1:1".
        start = re.search(r"\n" + re.escape(book) + r"\n\s*1:1 ", raw).start()
        following = [m.start() for t in titles for m in [re.search(r"\n" + re.escape(t) + r"\n\s*1:1 ", raw[start + 10 :])] if m]
        following = [start + 10 + f for f in following]
        end = min([f for f in following if f > start] or [len(raw)])
        body = raw[start:end]
        short = {"Called Genesis": "Genesis", "Called Exodus": "Exodus", "Luke": "Luke", "Apostles": "Acts"}
        name = next(v for k, v in short.items() if k in book)
        chapters: dict[int, list[str]] = {}
        for m in re.finditer(r"(\d+):(\d+) (.*?)(?=\s\d+:\d+ |\Z)", body, re.S):
            chapters.setdefault(int(m.group(1)), []).append(f"{m.group(2)} {' '.join(m.group(3).split())}")
        for ch, verses in chapters.items():
            pages.append({"label": f"{name} {ch}", "text": "\n".join(verses)})
    return pages


def split_text(text: str, label: str, size: int = 3500) -> list[dict]:
    paras = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
    pages, buf = [], ""
    for p in paras:
        p = " ".join(p.split())
        if buf and len(buf) + len(p) > size:
            pages.append(buf)
            buf = p
        else:
            buf = f"{buf}\n\n{p}" if buf else p
    if buf:
        pages.append(buf)
    return [{"label": f"{label}, part {i + 1}", "text": t} for i, t in enumerate(pages)]


def gutenberg(path: Path, label: str) -> list[dict]:
    raw = path.read_text(encoding="utf-8", errors="ignore").replace("\r\n", "\n")
    start = raw.find("*** START")
    end = raw.find("*** END")
    body = raw[raw.find("\n", start) : end if end > 0 else None]
    return split_text(body, label)


def html_text(path: Path, label: str) -> list[dict]:
    raw = path.read_text(encoding="latin-1")
    raw = re.sub(r"(?is)<(script|style|head).*?</\1>", "", raw)
    raw = re.sub(r"(?i)<\s*(p|br|div|h\d)[^>]*>", "\n\n", raw)
    text = html.unescape(re.sub(r"<[^>]+>", " ", raw))
    return split_text(text, label)


def extract(course: Path, reading: dict) -> list[dict]:
    pages: list[dict] = []
    for src in reading["sources"]:
        path = resolve(course, src["file"])
        kind = src.get("kind")
        if kind == "kjv":
            pages += kjv_books(path, src["books"])
        elif kind == "gutenberg":
            pages += gutenberg(path, reading["title"])
        elif kind == "html":
            pages += html_text(path, reading["title"])
        elif "printed" in src:
            idx = [p + WOOTTON_OFFSET for a, b in src["printed"] for p in range(a, b + 1)]
            pages += pdf_pages(path, idx, False, lambda i, _t: f"Wootton p. {i - WOOTTON_OFFSET}")
        else:
            doc_len = pymupdf.open(path).page_count
            a, b = src.get("pages", [0, doc_len - 1])
            in_sourcebook = "sourcebook/" in src["file"]
            stem = Path(src["file"]).stem
            wootton = re.search(r"\(Wootton pp (\d+)-\d+\)", stem)
            if wootton:
                fallback = lambda i, _a=int(wootton.group(1)): f"Wootton p. {_a + i}"  # noqa: E731
            else:
                name = reading["source"] if len(reading["sources"]) == 1 else stem.replace("hutchins-", "Hutchins ch. ")
                fallback = lambda i, _n=name: f"{_n}, p. {i + 1}"  # noqa: E731
            label = (lambda i, t, _f=fallback: printed_label(t, _f(i), prefix="Sourcebook ")) if in_sourcebook else (lambda i, _t, _f=fallback: _f(i))
            pages += pdf_pages(path, list(range(a, b + 1)), bool(src.get("ocr")), label)
    return pages


def main() -> None:
    course = course_dir()
    if not course.exists():
        sys.exit(f"Course folder not found: {course}")
    syllabus = json.loads(SYLLABUS.read_text())
    readings = []
    total = 0
    for r in syllabus["readings"]:
        if not r["sources"]:
            continue
        print(f"{r['id']}", flush=True)
        pages = extract(course, r)
        chars = sum(len(p["text"]) for p in pages)
        total += chars
        print(f"  {len(pages)} pages, {chars:,} chars")
        readings.append({"id": r["id"], "pages": pages})
    DATA.mkdir(exist_ok=True)
    OUT.write_text(json.dumps({"readings": readings}, ensure_ascii=False))
    print(f"\nWrote {OUT.relative_to(ROOT)}: {len(readings)} readings, {total:,} chars (~{total // 4:,} tokens)")


if __name__ == "__main__":
    main()
