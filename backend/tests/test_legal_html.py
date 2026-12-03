"""The legal pages as HTML (legal.legal_page_html): the fragment that nginx includes into the
fully rendered /terms, /refund, … (frontend/nginx.conf), and the Markdown renderer behind it."""

from __future__ import annotations

import html as html_lib
import re
from pathlib import Path

import pytest
from django.test import Client

from brick_dnn_core.legal_html import render_markdown

pytestmark = pytest.mark.django_db

SITE_LEGAL = Path(__file__).resolve().parents[2] / "deploy/sites/brickdnn.com/legal"


@pytest.fixture
def legal_dir(settings, tmp_path):
    settings.LEGAL_DIR = tmp_path / "legal"
    settings.LEGAL_DIR.mkdir()
    settings.LEGAL_LANGUAGE = ""
    return settings.LEGAL_DIR


def test_fragment_has_the_text_and_headers(legal_dir, settings):
    settings.LEGAL_LANGUAGE = "de"
    (legal_dir / "terms.md").write_text(
        "# Nutzungsbedingungen\n\n1. Seien Sie **nett**.\n", encoding="utf-8"
    )
    response = Client().get("/api/legal/terms/html/")
    assert response.status_code == 200
    assert response["Content-Type"] == "text/html; charset=utf-8"
    assert response["Content-Language"] == "de"
    assert response["X-Robots-Tag"] == "noindex"
    assert response["Cache-Control"] == "no-cache"
    html = response.content.decode()
    assert html.startswith('<article class="doc legal" lang="de">')
    assert "<h1>Nutzungsbedingungen</h1>" in html
    assert "<li>Seien Sie <strong>nett</strong>.</li>" in html


def test_without_a_language_no_lang(legal_dir):
    (legal_dir / "imprint.md").write_text("# Imprint\n", encoding="utf-8")
    response = Client().get("/api/legal/imprint/html/")
    assert response.content.decode().startswith('<article class="doc legal">')


def test_missing_page_is_an_empty_404(legal_dir):
    """nginx then includes nothing, and the app shows the page as before."""
    for path in ("/api/legal/terms/html/", "/api/legal/imprint/html/"):
        response = Client().get(path)
        assert response.status_code == 404
        assert response.content == b""
    assert Client().get("/api/legal/secret/html/").status_code == 404


def test_translation_gives_its_language(legal_dir, settings):
    settings.LEGAL_LANGUAGE = "de"
    (legal_dir / "privacy.md").write_text("# Datenschutz\n", encoding="utf-8")
    (legal_dir / "privacy.en.md").write_text("# Privacy\n", encoding="utf-8")
    english = Client().get("/api/legal/privacy/html/", HTTP_ACCEPT_LANGUAGE="en").content.decode()
    assert english.startswith('<article class="doc legal" lang="en">')
    assert "<h1>Privacy</h1>" in english
    german = Client().get("/api/legal/privacy/html/", HTTP_ACCEPT_LANGUAGE="de").content.decode()
    assert german.startswith('<article class="doc legal" lang="de">')
    assert "<h1>Datenschutz</h1>" in german


def test_only_get(legal_dir):
    (legal_dir / "terms.md").write_text("# Terms\n", encoding="utf-8")
    assert Client().post("/api/legal/terms/html/").status_code == 405


def test_html_and_unsafe_links_are_text():
    html = render_markdown(
        "<script>alert(1)</script> [x](javascript:alert(1)) [y](//evil.example) "
        '[ok](/imprint) <https://a.example/?q="x"> snake_case_name'
    )
    assert "<script>" not in html and "&lt;script&gt;" in html
    assert "javascript:" not in html and "evil.example" not in html
    assert '<a href="/imprint">ok</a>' in html
    assert 'href="https://a.example/?q=&quot;x&quot;"' in html
    assert "snake_case_name" in html


def test_markdown_subset():
    html = render_markdown(
        "# Title\n\nLine one\nLine two\n\n- a\n- b *c* `d`\n\n3. three\n4. four\n\n"
        "1. item\n   - nested\n\n> quoted\n\n---\n\n"
        "Write to max@example.com or see https://example.com."
    )
    assert "<h1>Title</h1>" in html
    assert "<p>Line one<br>Line two</p>" in html
    assert "<ul>\n<li>a</li>\n<li>b <em>c</em> <code>d</code></li>\n</ul>" in html
    assert '<ol start="3">' in html
    assert "<li><p>item</p>\n<ul>\n<li>nested</li>\n</ul></li>" in html
    assert "<blockquote><p>quoted</p></blockquote>" in html
    assert "<hr>" in html
    assert '<a href="mailto:max@example.com">max@example.com</a>' in html
    assert (
        '<a href="https://example.com" rel="noopener noreferrer">https://example.com</a>.' in html
    )


def test_language_sections_are_marked():
    html = render_markdown("# Refund\n\n## English\n\nIn English.\n\n## Deutsch\n\nAuf Deutsch.\n")
    assert '<section lang="en">\n<h2>English</h2>\n<p>In English.</p>\n</section>' in html
    assert '<section lang="de">\n<h2>Deutsch</h2>\n<p>Auf Deutsch.</p>\n</section>' in html


def words(text: str) -> str:
    return " ".join(text.split())


def html_words(html: str) -> str:
    text = re.sub(r"</?(?:a|strong|em|code)\b[^>]*>", "", html)
    return words(html_lib.unescape(re.sub(r"<[^>]+>", " ", text)))


def markdown_words(markdown: str) -> str:
    """Without list markers, emphasis, headings' # and link targets."""
    text = re.sub(r"^\s*(?:[-+*]|\d+\.)\s+", "", markdown, flags=re.M)
    text = re.sub(r"\]\([^)]*\)", "", text)
    return words(re.sub(r"[*`\[]|^#+|^>", "", text, flags=re.M))


@pytest.mark.parametrize(
    ("page", "language", "file"),
    [
        ("terms", "de", "terms.md"),
        ("refund", "de", "refund.md"),
        ("privacy", "de", "privacy.md"),
        ("accessibility", "de", "accessibility.md"),
        # The English translations, for English readers (the German text is binding).
        ("terms", "en", "terms.en.md"),
        ("privacy", "en", "privacy.en.md"),
        # Bilingual pages without a translation of their own: the same file in English.
        ("refund", "en", "refund.md"),
    ],
)
def test_pages_of_brickdnn_com(settings, page, language, file):
    """The texts in the repository come out whole: every paragraph's words are in the HTML."""
    settings.LEGAL_DIR = SITE_LEGAL
    settings.LEGAL_LANGUAGE = "de"
    response = Client().get(f"/api/legal/{page}/html/", HTTP_ACCEPT_LANGUAGE=language)
    html = response.content.decode()
    assert html.count("<h1>") == 1
    if file.endswith(".en.md"):
        assert html.startswith('<article class="doc legal" lang="en">')
        assert response["Content-Language"] == "en"
    rendered = html_words(html)
    for paragraph in (SITE_LEGAL / file).read_text(encoding="utf-8").split("\n\n"):
        expected = markdown_words(paragraph)
        assert expected in rendered, expected[:80]


@pytest.mark.parametrize("page", ["terms", "privacy"])
def test_the_english_translations_follow_the_german_texts(page):
    """Same date, same sections, and they say which version is binding."""
    german = (SITE_LEGAL / f"{page}.md").read_text(encoding="utf-8")
    english = (SITE_LEGAL / f"{page}.en.md").read_text(encoding="utf-8")
    assert "> This is a translation; the German version is legally binding." in english
    date = re.search(r"^Stand: (\d+)\. Dezember (\d{4})$", german, re.M)
    assert date and f"Last updated: {date[1]} December {date[2]}" in english
    sections = re.compile(r"^## (\d+)\.", re.M)
    assert sections.findall(english) == sections.findall(german)
    links = re.compile(r"\]\((/[a-z]+)\)")
    assert sorted(links.findall(english)) == sorted(links.findall(german))
