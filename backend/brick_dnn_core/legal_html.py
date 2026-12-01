"""The legal pages' Markdown as HTML, for the pages the server sends fully rendered (``/terms``,
``/refund``, … without JavaScript; legal.legal_page_html, docs/privacy.md).

The same small, safe subset as the app's renderer (frontend/src/legal/markdown.tsx), so both
show a text alike: headings, paragraphs (a single line break stays a line break), bulleted and
numbered lists (also nested), block quotes, horizontal rules, **bold**, *italic*, `code`,
[links](https://…), <https://…> and plain web and e-mail addresses. Everything else, raw HTML
included, is shown as text: every piece of text is escaped, and links only go to http(s),
mailto: and tel: addresses or to paths of this site.

A page written in both languages (sections ``## English`` and ``## Deutsch``, as the app's
languages.ts knows them) keeps both; each section is marked with its language.
"""

from __future__ import annotations

import re
from html import escape

LANGUAGE_SECTIONS = {"English": "en", "Deutsch": "de"}

# ------------------------------------------------------------------------------------- links


def safe_href(raw: str) -> str | None:
    """``raw`` if it is a safe link target, otherwise None (the link is shown as text)."""
    href = raw.strip()
    if not href or re.search(r"[\x00- \x7f]", href):
        return None
    if re.match(r"(https?://|mailto:|tel:)", href, re.IGNORECASE):
        return href
    # A path of this site; not "//host" or "/\host", which browsers treat as another site.
    if re.match(r"/(?![/\\])", href) or href.startswith("#"):
        return href
    return None


def _link(href: str, label_html: str) -> str:
    external = ' rel="noopener noreferrer"' if re.match(r"https?:", href, re.IGNORECASE) else ""
    return f'<a href="{escape(href)}"{external}>{label_html}</a>'


# ------------------------------------------------------------------------------------ inline

ESCAPE = re.compile(r"\\([!-/:-@\[-`{-~])")
CODE = re.compile(r"(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)")
AUTOLINK = re.compile(r"<((?:https?://|mailto:|tel:)[^\s<>]+)>", re.IGNORECASE)
AUTOLINK_EMAIL = re.compile(r"<([^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)>")
LINK = re.compile(
    r"\[((?:[^\[\]\\]|\\.)*)\]\(\s*<?([^\s()<>]*(?:\([^\s()<>]*\)[^\s()<>]*)*)>?"
    r"(?:\s+(?:\"[^\"]*\"|'[^']*'))?\s*\)"
)
STRONG = re.compile(r"(\*\*|__)(?=\S)([\s\S]*?\S)\1")
EMPHASIS = re.compile(r"([*_])(?=\S)([\s\S]*?\S)\1")
# Trailing punctuation belongs to the sentence, not to the address.
URL = re.compile(r"https?://[^\s<>]*[^\s<>.,:;\"'!?)\]*_]", re.IGNORECASE)
# Bounded, so that long runs of word characters cannot make the search slow.
EMAIL = re.compile(
    r"[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){0,8}\.[a-z]{2,24}(?![\w-])", re.IGNORECASE
)


def _is_word(char: str) -> bool:
    return bool(char) and (char.isalnum() or char == "_")


def inline(text: str, links: bool = True) -> str:
    """The HTML of a paragraph's text; ``links=False`` inside a link's text."""
    out: list[str] = []
    plain: list[str] = []

    def flush() -> None:
        if plain:
            out.append(escape("".join(plain), quote=False))
            plain.clear()

    def push(html: str) -> None:
        flush()
        out.append(html)

    def link(href: str, label: str, raw: str) -> None:
        safe = safe_href(href) if links else None
        if safe:
            push(_link(safe, escape(label, quote=False)))
        else:
            plain.append(raw)

    i = 0
    while i < len(text):
        char = text[i]
        before = text[i - 1] if i else ""
        if char == "\n":
            while plain and plain[-1] in " \t":
                plain.pop()
            push("<br>")
            i += 1
            continue
        if char == "\\":
            if text[i + 1 : i + 2] == "\n":
                i += 1  # a backslash at the end of a line is a line break, as in CommonMark
                continue
            if m := ESCAPE.match(text, i):
                plain.append(m[1])
                i = m.end()
                continue
        if char == "`" and (m := CODE.match(text, i)):
            code = re.sub(r"^ (.+) $", r"\1", m[2])
            push(f"<code>{escape(code, quote=False)}</code>")
            i = m.end()
            continue
        if char == "<":
            if m := AUTOLINK.match(text, i):
                link(m[1], m[1], m[0])
                i = m.end()
                continue
            if m := AUTOLINK_EMAIL.match(text, i):
                link(f"mailto:{m[1]}", m[1], m[0])
                i = m.end()
                continue
        if char == "[" and links and (m := LINK.match(text, i)):
            label = inline(m[1], links=False)
            href = safe_href(re.sub(r"\\([()])", r"\1", m[2]))
            # An unsafe target: keep the text, drop the link.
            push(_link(href, label) if href else label)
            i = m.end()
            continue
        if char in "*_":
            # Underscores only at word boundaries: snake_case stays as it is.
            boundary = char == "*" or not _is_word(before)
            for pattern, tag in ((STRONG, "strong"), (EMPHASIS, "em")):
                m = pattern.match(text, i) if boundary else None
                if (
                    m
                    and m[1][0] == char
                    and (char == "*" or not _is_word(text[m.end() : m.end() + 1]))
                ):
                    push(f"<{tag}>{inline(m[2], links)}</{tag}>")
                    i = m.end()
                    break
            else:
                m = None
            if m:
                continue
        if links and char in "hH" and not _is_word(before) and (m := URL.match(text, i)):
            link(m[0], m[0], m[0])
            i = m.end()
            continue
        if (
            links
            and _is_word(char)
            and not _is_word(before)
            and before not in (".", "@")
            and (m := EMAIL.match(text, i))
        ):
            link(f"mailto:{m[0]}", m[0], m[0])
            i = m.end()
            continue
        plain.append(char)
        i += 1
    flush()
    return "".join(out)


# ------------------------------------------------------------------------------------ blocks

HEADING = re.compile(r"^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$")
RULE = re.compile(r"^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$")
QUOTE = re.compile(r"^ {0,3}> ?(.*)$")
BULLET = re.compile(r"^( {0,3})([-*+])([ \t]+)(.*)$")
ORDERED = re.compile(r"^( {0,3})(\d{1,9})([.)])([ \t]+)(.*)$")


def _marker(line: str) -> tuple[bool, int, int, str] | None:
    """(ordered, start, width, text) of a list item's first line, or None."""
    if (m := BULLET.match(line)) and not RULE.match(line):
        return False, 1, len(m[1]) + 1 + len(m[3]), m[4]
    if m := ORDERED.match(line):
        return True, int(m[2]), len(m[1]) + len(m[2]) + 1 + len(m[4]), m[5]
    return None


def _blank(line: str) -> bool:
    return not line.strip()


def _indent(line: str) -> int:
    return len(line) - len(line.lstrip())


def _starts_block(line: str) -> bool:
    return bool(HEADING.match(line) or RULE.match(line) or QUOTE.match(line) or _marker(line))


def _list(lines: list[str], start: int) -> tuple[str, int]:
    ordered, first, _, _ = _marker(lines[start])  # type: ignore[misc]
    items: list[str] = []
    i = start
    while True:
        _, _, width, text = _marker(lines[i])  # type: ignore[misc]
        content = [text]
        i += 1
        while i < len(lines):
            line = lines[i]
            if _blank(line):
                after = i + 1
                while after < len(lines) and _blank(lines[after]):
                    after += 1
                if after < len(lines) and _indent(lines[after]) >= width:
                    content.extend("" for _ in range(i, after))
                    i = after
                    continue
                break
            if _indent(line) >= width:
                content.append(line[width:])
            elif _starts_block(line):
                break
            else:
                content.append(line.strip())  # a paragraph that goes on without indentation
            i += 1
        blocks = _blocks(content)
        # Items of a list hold their text without a paragraph around it.
        if len(blocks) == 1 and blocks[0][0] == "p":
            items.append(f"<li>{blocks[0][1]}</li>")
        else:
            items.append(f"<li>{_join(blocks)}</li>")
        after = i
        while after < len(lines) and _blank(lines[after]):
            after += 1
        sibling = _marker(lines[after]) if after < len(lines) else None
        if sibling and sibling[0] == ordered:
            i = after
            continue
        body = "\n".join(items)
        if ordered:
            start_attr = f' start="{first}"' if first != 1 else ""
            return f"<ol{start_attr}>\n{body}\n</ol>", i
        return f"<ul>\n{body}\n</ul>", i


def _blocks(lines: list[str]) -> list[tuple[str, str]]:
    """(kind, html) of each block. kind is "p" for a paragraph (whose html has no <p> around
    it, so that a list item can hold it bare) and "h<level>:<text>" for a heading."""
    blocks: list[tuple[str, str]] = []
    i = 0
    while i < len(lines):
        line = lines[i]
        if _blank(line):
            i += 1
        elif RULE.match(line):
            blocks.append(("hr", "<hr>"))
            i += 1
        elif m := HEADING.match(line):
            level = len(m[1])
            text = m[2] or ""
            blocks.append((f"h{level}:{text.strip()}", f"<h{level}>{inline(text)}</h{level}>"))
            i += 1
        elif QUOTE.match(line):
            inner: list[str] = []
            while i < len(lines) and not _blank(lines[i]):
                quoted = QUOTE.match(lines[i])
                inner.append(quoted[1] if quoted else lines[i])
                i += 1
            blocks.append(("quote", f"<blockquote>{_join(_blocks(inner))}</blockquote>"))
        elif _marker(line):
            html, i = _list(lines, i)
            blocks.append(("list", html))
        else:
            paragraph = [line.strip()]
            i += 1
            while i < len(lines) and not _blank(lines[i]) and not _starts_block(lines[i]):
                paragraph.append(lines[i].strip())
                i += 1
            blocks.append(("p", inline("\n".join(paragraph))))
    return blocks


def _join(blocks: list[tuple[str, str]]) -> str:
    return "\n".join(f"<p>{html}</p>" if kind == "p" else html for kind, html in blocks)


def render_markdown(text: str) -> str:
    """The HTML of a legal page's Markdown. The sections of a page in both languages
    (``## English``, ``## Deutsch``) each become a ``<section lang="…">``."""
    lines = text.replace("\r\n", "\n").replace("\r", "\n").replace("\t", "    ").split("\n")
    parts: list[str] = []
    section: list[tuple[str, str]] = []
    language: str | None = None

    def close() -> None:
        if language:
            parts.append(f'<section lang="{language}">\n{_join(section)}\n</section>')
        elif section:
            parts.append(_join(section))
        section.clear()

    for block in _blocks(lines):
        kind = block[0]
        found = LANGUAGE_SECTIONS.get(kind[3:]) if kind.startswith("h2:") else None
        if found or (language and kind.startswith(("h1:", "h2:"))):
            close()
            language = found
        section.append(block)
    close()
    return "\n".join(parts)
