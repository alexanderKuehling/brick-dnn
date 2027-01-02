"""The agent activity and the approval requests in the reader's language.

The server writes what an assistant did as English sentences and stores them
(agent_activity.py: ``Described``, ``REST_PHRASES``; approvals.py: the phrase of a request, its
reason and what it exposes), also for entries that were written long before somebody reads them
in another language. Like messages.py does for the package's messages, this module translates
them on the way out: it knows every sentence they can build, as English *templates* with typed
placeholders (``"save {obj} with {count}"``), matches a stored sentence against them, translates
the values by their type and puts them into the translated template. What matches no template
stays as it is, so an entry written by an older version still shows.

- A **phrase** is what an action does, as an infinitive (``"delete {obj}"``). The German one
  ends with its verb (``"{obj} löschen"``). A summary says that it was done (``"Deleted …"``:
  German the verb's participle, ``"… gelöscht"``, from PARTICIPLES) or ``"Could not …"``
  (``"Fehlgeschlagen: … löschen"``); a request for approval shows the phrase itself.
- After the phrase, a summary may have **tails**: what came of it (``", now version 4"``,
  ``": completed, test accuracy 96.7 %"``), each a template of its own.
- **Objects** (``{obj}``, ``{dat}``, ``{nom}``) are the networks, trainings, datasets … an action
  was about: ``network “House prices” (#12)``, ``a dataset``, ``the built-in dataset “MNIST”``.
  German needs their case: ``{obj}`` is the accusative, ``{dat}`` the dative (after „mit“,
  „von“, „in“), ``{nom}`` the nominative; each case is a context of its own in django.po.
- **Counts** (``{count}``) are "3 layers"; their nouns are translated with ``npgettext``.

The msgids are collected by ``manage.py update_translations`` (translations.py, context
``agent activity``). tests/test_activity_texts.py builds summaries with the real describers
and checks that each one is translated.
"""

from __future__ import annotations

import functools
import re
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from django.utils import translation
from django.utils.translation import npgettext, pgettext

CONTEXT = "agent activity"
# The cases of an object, as contexts of their msgids.
CASES = {"obj": "accusative", "dat": "dative", "nom": "nominative"}


def _german() -> bool:
    return (translation.get_language() or "en").split("-")[0] != "en"


def _tr(text: str, context: str = CONTEXT) -> str | None:
    """The translation of a template, or None if it has none (some are the same in German:
    ": {count}")."""
    translated = pgettext(context, text)
    if translated != text:
        return translated
    from django.utils.translation import trans_real

    catalog = trans_real.translation(translation.get_language() or "en")._catalog
    return translated if f"{context}\x04{text}" in catalog else None


# --------------------------------------------------------------------------- #
# Values
# --------------------------------------------------------------------------- #

NAME = r"“[^”]*”"
INT = r"\d{1,3}(?:,\d{3})*|\d+"
DECIMAL = r"-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:e[-+]?\d+)?"


def _number(text: str) -> str:
    """A number in German: "3,072" -> "3.072", "0.25" -> "0,25"."""
    return text.replace(",", "\u0001").replace(".", ",").replace("\u0001", ".")


# The nouns of counts (agent_activity.count and its callers): (singular, plural).
COUNT_NOUNS = (
    ("layer", "layers"),
    ("connection", "connections"),
    ("line", "lines"),
    ("column", "columns"),
    ("sample", "samples"),
    ("image", "images"),
    ("error", "errors"),
    ("problem", "problems"),
    ("epoch", "epochs"),
    ("trial", "trials"),
    ("run", "runs"),
    ("saved network", "saved networks"),
    ("training run", "training runs"),
    ("other person", "other people"),
    ("label", "labels"),
    ("item", "items"),
    ("suggestion", "suggestions"),
)
_COUNT_WORDS = {word: pair for pair in COUNT_NOUNS for word in pair}
COUNT = rf"(?:{INT}) (?:{'|'.join(sorted(map(re.escape, _COUNT_WORDS), key=len, reverse=True))})"


def _count(text: str) -> str:
    number, noun = text.split(" ", 1)
    singular, plural = _COUNT_WORDS[noun]
    n = int(number.replace(",", ""))
    word = npgettext(CONTEXT, singular, plural, n)
    if word in (singular, plural):
        return text
    return f"{_number(number)} {word}"


def _name(text: str) -> str:
    return f"„{text[1:-1]}“"


# Words that stand as values: a status, a metric, a method, a language of code.
WORDS = (
    # Status of a run or an approval request.
    "queued",
    "running",
    "completed",
    "stopped",
    "failed",
    "cancelled",
    "pending",
    "approved",
    "denied",
    "expired",
    "executed",
    # The method of an ensemble.
    "average",
    "stacking",
    # The objective of a search (agent_activity.METRIC_WORDS).
    "accuracy",
    "balanced accuracy",
    "macro F1",
    "ROC AUC",
    "PR AUC",
    "RMSE",
    "MAE",
    "R²",
    "IoU",
    "Dice",
    # The headline result of a run (agent_activity.HEADLINE_METRICS).
    "test accuracy",
    "test IoU without the background",
    "test mean IoU",
    "test R²",
    "test RMSE",
    "test loss",
    "validation accuracy",
    "validation IoU without the background",
    "validation mean IoU",
    "validation R²",
    "validation RMSE",
    "validation loss",
    "training accuracy (optimistic)",
    "training loss (optimistic)",
)
WORD = "|".join(sorted(map(re.escape, WORDS), key=len, reverse=True))
CODE = r"PyTorch|scikit-learn"
SIZE = r"\d+(?:\.\d)? (?:B|KB|MB)"
METRIC_VALUE = r"-?\d+(?:\.\d+)?(?:e[-+]?\d+)?(?: %)?"


def _word(text: str) -> str:
    return _tr(text) or text


@dataclass(frozen=True)
class Leaf:
    pattern: str
    render: Callable[[str], str]


LEAVES: dict[str, Leaf] = {
    "name": Leaf(NAME, _name),
    "number": Leaf(INT, _number),
    "decimal": Leaf(DECIMAL, _number),
    "count": Leaf(COUNT, _count),
    "word": Leaf(WORD, _word),
    "code": Leaf(CODE, lambda text: text),
    "size": Leaf(SIZE, _number),
    "value": Leaf(METRIC_VALUE, lambda text: _number(text).replace(" %", " %")),
    # Names of tools, routes, methods and agents: kept as they are.
    "text": Leaf(r"[^\s“”]+", lambda text: text),
    "agent": Leaf(r".+?", lambda text: text),
}


# --------------------------------------------------------------------------- #
# Templates
# --------------------------------------------------------------------------- #

# Objects: what an action was about (agent_activity.phrase_of, training_data, …).
OBJECTS = (
    "network {name} (#{number})",
    "training {name} (#{number})",
    "dataset {name} (#{number})",
    "data file {name} (#{number})",
    "data preparation {name} (#{number})",
    "label set {name} (#{number})",
    "network {name}",
    "training {name}",
    "dataset {name}",
    "data file {name}",
    "data preparation {name}",
    "label set {name}",
    "ensemble {name}",
    "network #{number}",
    "dataset #{number}",
    "data file #{number}",
    "data preparation #{number}",
    "label set #{number}",
    "approval request #{number}",
    "the built-in dataset {name}",
    "a network of {count}",
    "a network",
    "a training run",
    "a training",
    "a dataset",
    "a data file from a link",
    "a data file",
    "a data preparation",
    "a label set",
    "an ensemble",
    "an uploaded dataset",
    "a built-in dataset",
    "random demo data",
    "an approval request",
)

# Phrases: what an action does (agent_activity.py and approvals.py). {obj} is the accusative,
# {dat} the dative.
PHRASES = (
    # MCP tools
    "read how the tools work",
    "look up the layer types",
    "look up the example networks",
    "analyze {obj}",
    "generate code for {obj}",
    "list the saved networks",
    "open {obj}",
    "create {obj} with {count}",
    "create {obj}",
    "save {obj} with {count}",
    "save {obj}",
    "delete {obj}",
    "look up the training options and datasets",
    "upload {obj} in {dat}",
    "upload {obj}",
    "check {obj} against {dat}",
    "start {obj} on {dat} in {dat2}",
    "start {obj} on {dat}",
    "train several models on {name} to predict {name2}",
    "train several models on {name}",
    "predict {name} with a finished model",
    "list the training runs",
    "check {obj}",
    "stop {obj}",
    "get a download link for the weights of {dat}",
    "publish {obj} to Hugging Face as a private model repository {name}",
    "publish {obj} to Hugging Face as a public model repository {name}",
    "publish {obj} to Hugging Face",
    "predict {count} with {dat}",
    "predict samples with {dat}",
    "set the decision threshold of {dat} to {decimal}",
    "set the decision threshold of {dat}",
    "combine {count} into {dat}",
    "list its approval requests",
    "call an unknown tool {name}",
    "look at {obj}",
    "create an upload link for {name}, shared in {dat}",
    "create an upload link for {text}",
    "create an upload link",
    "list its data files",
    "import {obj}",
    "list its data preparations",
    "look up the data preparation steps",
    "preview {dat}",
    "get the script of {dat}",
    "change {obj}",
    "apply a suggested fix to {obj}",
    "reuse the unchanged training dataset of {dat}",
    "create a training dataset from {dat}",
    "look up its usage and budget",
    "share {obj} in {dat}",
    # Labeling (mcp_labeling.py)
    "list its label sets",
    "read items of {dat}",
    "propose labels for {obj}",
    "get suggestions of a training for {obj}",
    "confirm labels of {dat}",
    "get suggestions for {name} (about {minutes})",
    "confirm {count} ({agent}) in {name}",
    "rename the class {name} to {name2} in {name3}",
    "merge the class {name} into {name2} in {name3}",
    "delete the label set {name}",
    # Explanations (mcp_explain.py)
    "get the validation samples of {dat}",
    "get a saliency map and Grad-CAM of {dat}",
    "get feature attributions of {dat}",
    "get the permutation importance of {dat}",
    "get the decision boundary of {dat}",
    "get an explanation of {dat}",
    "get the layer activations of {dat}",
    "look at how {dat} can be explained",
    # REST routes
    "log a run from elsewhere",
    "update {obj}",
    "log points of {dat}",
    "finish {obj}",
    "list the datasets",
    "download the weights of {dat}",
    "look at what publishing {dat} would upload",
    "list the files of a dataset on Hugging Face",
    "change the weights of {dat}",
    "predict a file with {dat}",
    "download a predicted file of {dat}",
    "discard a predicted file of {dat}",
    "look at the predicted masks of {dat}",
    "open a predicted mask of {dat}",
    "list the data files",
    "rename {obj}",
    "list the data preparations",
    "export {obj} as a training dataset",
    "download {obj}",
    "duplicate {obj}",
    "list the members of {dat}",
    "invite someone to {dat}",
    "change a member's role in {dat}",
    "remove a member from {dat}",
    "change the share link of {dat}",
    "list the data shared in {dat}",
    "share data in {dat}",
    "stop sharing data in {dat}",
    "open the history of {dat}",
    "name a version of {dat}",
    "open a version of {dat}",
    "rename a version of {dat}",
    "restore a version of {dat}",
    "read the comments on {dat}",
    "comment on {obj}",
    "change a comment on {dat}",
    "delete a comment on {dat}",
    "look up the data preparation options",
    "read the account details",
    "check the server status",
    "read the API index",
    "open a network shared by link",
    "duplicate a network shared by link",
    "read the list of legal pages",
    "read a legal page",
    "call {text} {text2}",
)

# What came of an action, after its phrase.
TAILS = (
    ": valid",
    ", {number} parameters",
    ": it fits",
    ": {count}",
    " ({word})",
    " ({code})",
    " ({count})",
    ", now version {number}",
    ", hyperparameter search with {count}",
    " by {word}",
    ", position {number} in the queue",
    ", trial {number} of {number2}",
    ", epoch {number} of {number2}",
    ", {word} {value}",
    ": {word}",
    ", {count}",
    " as {name}",
    ": {size}, {count}, {count2}",
)

# Whole summaries other than "<done phrase><tails>" and "Could not <phrase><tails>".
SUMMARIES = (
    "Could not {phrase}",
    "Listed {count}",
    "Queued {obj} on {dat} in {dat2}",
    "Queued {obj} on {dat}",
    "Queued {obj} of {count}",
    "Called {text}",
)
# Summaries of approvals (approvals.py), around another summary ({plain}) or a phrase.
APPROVAL_SUMMARIES = (
    "Asked for approval to {phrase} (request #{number})",
    "Denied: {phrase} (request #{number})",
    "Allowed {agent} to {phrase} once, approved by you (request #{number})",
    "{plain}, approved by you (request #{number})",
    "{plain}; to {phrase} it asked for approval (request #{number})",
    "{plain} (request #{number})",
)

# The texts of an approval request besides its phrase (approvals.py): why it needs approval,
# what it exposes, its warning, the data and the network of a training.
NOTES = (
    "The CPU time of this training cannot be estimated.",
    "Every training needs approval (estimated {minutes}).",
    "The estimated CPU time ({minutes}, roughly {minutes2} to {minutes3}) is above the "
    "{minutes4} that trainings may use without approval.",
    "The estimated CPU time ({minutes}) is above the {minutes2} that may be used without approval.",
    "Assistants propose labels; confirming them needs the user's approval.",
    "Links that work without logging in need approval.",
    "Sharing in a project needs approval.",
    "Publishing to Hugging Face needs approval.",
    "Deleting needs approval.",
    "Deleting cannot be undone.",
    "A link to the trained weights of {dat} that works without logging in for {number} "
    "minutes after you approve: anyone who gets the link can download them.",
    "The people in {dat} ({people}) can then see {obj} and train on it.",
    "The people in {dat} ({people}) can then see {obj}, its steps and the data file it "
    "prepares; the editors of the network can change it.",
    "A one-time link that uploads a file without logging in, valid for {number} minutes after "
    "you approve. The dataset it creates is shared in {dat}: the people in it ({people}) can "
    "see it and train on it.",
    "The trained model of {dat}, its generated script, the network, its preprocessing and a "
    "model card with its results are uploaded to Hugging Face (USA) into a private repository "
    "{name} (licence {text}): only the Hugging Face account (and the members of its "
    "organization) can see them. Once you approve, the agent may do this once within {number} "
    "hours with its own Hugging Face access token, which Brick DNN never stores.",
    "The trained model of {dat}, its generated script, the network, its preprocessing and a "
    "model card with its results are uploaded to Hugging Face (USA) into a public repository "
    "{name} (licence {text}): anyone can see and download them. Once you approve, the agent "
    "may do this once within {number} hours with its own Hugging Face access token, which "
    "Brick DNN never stores.",
    # The network of a training (agent_activity.graph_summary).
    "{count} ({agent}), {count2}",
    "{count}, {count2}",
)
# Parts of the notes.
PARTS = {
    "people": ("nobody else yet, but anyone added later", "{count} now and anyone added later"),
    "minutes": ("{decimal} CPU min", "an unknown number of CPU minutes"),
}


# --------------------------------------------------------------------------- #
# German verbs: infinitive -> participle (the end of a German phrase).
# --------------------------------------------------------------------------- #

PARTICIPLES = {
    "abfragen": "abgefragt",
    "abrufen": "abgerufen",
    "abschließen": "abgeschlossen",
    "aktualisieren": "aktualisiert",
    "analysieren": "analysiert",
    "anlegen": "angelegt",
    "ansehen": "angesehen",
    "anwenden": "angewendet",
    "aufrufen": "aufgerufen",
    "auflisten": "aufgelistet",
    "beenden": "beendet",
    "bestätigen": "bestätigt",
    "benennen": "benannt",
    "duplizieren": "dupliziert",
    "einladen": "eingeladen",
    "entfernen": "entfernt",
    "erstellen": "erstellt",
    "erzeugen": "erzeugt",
    "exportieren": "exportiert",
    "herunterladen": "heruntergeladen",
    "hochladen": "hochgeladen",
    "importieren": "importiert",
    "kombinieren": "kombiniert",
    "kommentieren": "kommentiert",
    "lesen": "gelesen",
    "löschen": "gelöscht",
    "nachschlagen": "nachgeschlagen",
    "protokollieren": "protokolliert",
    "prüfen": "geprüft",
    "setzen": "gesetzt",
    "speichern": "gespeichert",
    "starten": "gestartet",
    "stoppen": "gestoppt",
    "teilen": "geteilt",
    "trainieren": "trainiert",
    "umbenennen": "umbenannt",
    "verwerfen": "verworfen",
    "veröffentlichen": "veröffentlicht",
    "vorhersagen": "vorhergesagt",
    "vorschlagen": "vorgeschlagen",
    "wiederherstellen": "wiederhergestellt",
    "wiederverwenden": "wiederverwendet",
    "zusammenlegen": "zusammengelegt",
    "ändern": "geändert",
    "öffnen": "geöffnet",
}


def _done(phrase: str) -> str:
    """A German phrase as done: its last word (the verb) as participle."""
    head, _, verb = phrase.rpartition(" ")
    done = PARTICIPLES.get(verb, verb)
    return f"{head} {done}" if head else done


def past_tense(phrase: str) -> str:
    from .agent_activity import past_tense as english

    return english(phrase)


# --------------------------------------------------------------------------- #
# Matching
# --------------------------------------------------------------------------- #

_SLOT = re.compile(r"\{([a-z]+)(\d*)\}")


def _slot_kind(name: str) -> str:
    """The kind of a placeholder: "dat2" -> "object", "count2" -> "count"."""
    base = re.sub(r"\d+$", "", name)
    return "object" if base in CASES else base


@functools.cache
def _rules(kind: str) -> tuple[str, ...]:
    return {
        "object": OBJECTS,
        "phrase": PHRASES,
        "tail": TAILS,
        "note": NOTES,
        "people": PARTS["people"],
        "minutes": PARTS["minutes"],
    }[kind]


@functools.cache
def _pattern(kind: str) -> str:
    """A regular expression (without groups) for a value of ``kind``."""
    if kind in LEAVES:
        return LEAVES[kind].pattern
    if kind == "tails":
        return f"(?:{_pattern('tail')})*"
    if kind in ("phrase", "plain"):
        # Checked when the value is translated: a pattern of every phrase would be slow to
        # compile (the literal text around them separates them well enough).
        return ".+?"
    return "(?:" + "|".join(_regex(rule) for rule in _rules(kind)) + ")"


def _regex(template: str, groups: bool = False) -> str:
    out, last, seen = "", 0, set()
    for match in _SLOT.finditer(template):
        out += re.escape(template[last : match.start()])
        name = match.group(1) + match.group(2)
        inner = _pattern(_slot_kind(name))
        if groups and name not in seen:
            out += f"(?P<{name}>{inner})"
            seen.add(name)
        else:
            out += f"(?:{inner})"
        last = match.end()
    return out + re.escape(template[last:])


@functools.cache
def _compiled(template: str) -> re.Pattern[str]:
    return re.compile(_regex(template, groups=True), re.S)


def _fill(template: str, values: dict[str, str]) -> str:
    return _SLOT.sub(lambda m: values.get(m.group(1) + m.group(2), m.group(0)), template)


def _value(name: str, text: str) -> str | None:
    kind = _slot_kind(name)
    if kind in LEAVES:
        return LEAVES[kind].render(text)
    if kind == "object":
        return _object(text, CASES[re.sub(r"\d+$", "", name)])
    if kind == "phrase":
        return _phrase(text)
    if kind == "plain":
        return _plain(text)
    if kind in ("people", "minutes"):
        return _one(kind, text)
    return None


def _translate(template: str, match: re.Match[str], translated: str) -> str | None:
    values = {}
    for name, text in match.groupdict().items():
        value = _value(name, text)
        if value is None:
            return None
        values[name] = value
    return _fill(translated, values)


def _one(kind: str, text: str, context: str = CONTEXT) -> str | None:
    for template in _rules(kind):
        match = _compiled(template).fullmatch(text)
        if match:
            translated = _tr(template, context)
            return None if translated is None else _translate(template, match, translated)
    return None


def _object(text: str, case: str) -> str | None:
    return _one("object", text, f"{CONTEXT} ({case})")


def _phrase(text: str) -> str | None:
    """An infinitive phrase ("delete training “GP 1”"), German."""
    return _one("phrase", text)


@functools.cache
def _tail(template: str) -> re.Pattern[str]:
    """One tail at the start of the text, if the rest is tails too."""
    rest = f"(?=(?:{_pattern('tail')})*$)"
    return re.compile(_regex(template, groups=True) + rest, re.S)


@functools.cache
def _with_tails(template: str) -> re.Pattern[str]:
    return re.compile(_regex(template, groups=True) + f"(?P<tails>{_pattern('tails')})", re.S)


def _tails(text: str) -> str | None:
    """Tails (", now version 4: …"), German."""
    out = ""
    while text:
        for template in TAILS:
            match = _tail(template).match(text)
            if match:
                translated = _tr(template)
                part = None if translated is None else _translate(template, match, translated)
                if part is None:
                    return None
                out += part
                text = text[match.end() :]
                break
        else:
            return None
    return out


@functools.cache
def _past(phrase: str) -> tuple[str, re.Pattern[str]]:
    """The first word of a phrase in the past ("Deleted") and the pattern of the summary."""
    done = past_tense(phrase)
    return done.split(" ", 1)[0], _with_tails(done)


def _plain(text: str) -> str | None:
    """A summary of an action (not an approval), German."""
    first = text.split(" ", 1)[0]
    for phrase in PHRASES:
        verb, pattern = _past(phrase)
        match = pattern.fullmatch(text) if verb == first else None
        if match is None:
            continue
        values = dict(match.groupdict())
        tails = _tails(values.pop("tails"))
        translated = _tr(phrase)
        if tails is None or translated is None:
            return None
        filled = {}
        for name, value in values.items():
            converted = _value(name, value)
            if converted is None:
                return None
            filled[name] = converted
        return _done(_fill(translated, filled)) + tails
    for template in SUMMARIES:
        match = _with_tails(template).fullmatch(text)
        if match:
            translated = _tr(template)
            values = dict(match.groupdict())
            tails = _tails(values.pop("tails"))
            if translated is None or tails is None:
                return None
            filled = {}
            for name, value in values.items():
                converted = _value(name, value)
                if converted is None:
                    return None
                filled[name] = converted
            return _fill(translated, filled) + tails
    return None


def _capital(text: str) -> str:
    return text[:1].upper() + text[1:]


# --------------------------------------------------------------------------- #
# What the views use
# --------------------------------------------------------------------------- #


def summary(text: str) -> str:
    """The summary of an agent activity entry (or of an approved request), German if the
    request is German."""
    if not text or not _german():
        return text
    try:
        for template in APPROVAL_SUMMARIES:
            match = _compiled(template).fullmatch(text)
            if match:
                translated = _tr(template)
                result = None if translated is None else _translate(template, match, translated)
                if result is not None:
                    return _capital(result)
        result = _plain(text)
    except re.error:  # pragma: no cover - the templates are tested
        return text
    return _capital(result) if result is not None else text


def phrase(text: str) -> str:
    """What an approval request asks to do ("Delete training “GP 1”"), German."""
    if not text or not _german():
        return text
    result = _phrase(text[:1].lower() + text[1:])
    return _capital(result) if result is not None else text


def note(text: Any) -> Any:
    """A reason, a warning or what an approval exposes, German."""
    if not isinstance(text, str) or not text or not _german():
        return text
    result = _one("note", text)
    return result if result is not None else text


def data_words(text: Any) -> Any:
    """The data of a training ("the built-in dataset “MNIST”"), German, as a subject."""
    if not isinstance(text, str) or not text or not _german():
        return text
    result = _object(text, "nominative")
    return _capital(result) if result is not None else text


def entry(data: dict[str, Any]) -> dict[str, Any]:
    """An entry of the agent activity (agent_activity.entry_data) for the web app."""
    return {**data, "summary": summary(data.get("summary") or "")}


def approval(data: dict[str, Any]) -> dict[str, Any]:
    """An approval request (approvals.approval_data) for the web app."""
    if not _german():
        return data
    return {
        **data,
        "summary": phrase(data.get("summary") or ""),
        "reason": note(data.get("reason")),
        "exposes": note(data.get("exposes")),
        "warning": note(data.get("warning")),
        "network": note(data.get("network")),
        "dataset": data_words(data.get("dataset")),
        "done": summary(data["done"]) if isinstance(data.get("done"), str) else data.get("done"),
    }


def messages() -> list[tuple[str, str]]:
    """(msgid, context) of every template, for update_translations."""
    found: list[tuple[str, str]] = []
    for case in CASES.values():
        found.extend((text, f"{CONTEXT} ({case})") for text in OBJECTS)
    for group in (PHRASES, TAILS, SUMMARIES, APPROVAL_SUMMARIES, NOTES, WORDS):
        found.extend((text, CONTEXT) for text in group)
    for texts in PARTS.values():
        found.extend((text, CONTEXT) for text in texts)
    return found
