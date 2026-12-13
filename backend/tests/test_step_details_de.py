"""The lines under the steps of a preparation and the summaries of feature selection and
balancing in German (messages.py: DETAIL_TEMPLATES, the whole sentences of selection.py)."""

from __future__ import annotations

import pytest
from django.utils import translation

from brick_dnn_core import messages

DETAILS = {
    "was Old name": "vorher Old name",
    "categories → numbers, 3 values became missing": "Kategorien → Zahlen, 3 Werte jetzt fehlend",
    "text → dates (format %Y-%m-%d)": "Text → Datumsangaben (Format %Y-%m-%d)",
    "12 values replaced": "12 Werte ersetzt",
    "parts taken: 'a' (3), 'b' (2) and 4 more": "übernommene Teile: 'a' (3), 'b' (2) und 4 weitere",
    "'other.csv': 900 rows, 9 columns": "'other.csv': 900 Zeilen, 9 Spalten",
    "2 new columns · 3 missing dates, their parts are missing too": (
        "2 neue Spalten · 3 fehlende Datumsangaben, deren Teile fehlen ebenfalls"
    ),
    "5 categories of 12, the rest in 'x_other', 'a' dropped": (
        "5 Kategorien von 12, der Rest in 'x_other', 'a' entfernt"
    ),
    "kept 3 of 8 categories": "3 von 8 Kategorien behalten",
    "1.2 … 3,400.5, 4 missing": "1,2 … 3.400,5, 4 fehlend",
    "12.5 % missing": "12,5\u00a0% fehlend",
    "median 34.5": "Median 34,5",
    "most frequent 'red'": "häufigster Wert 'red'",
    "compared on 4 columns with 1,200 sampled training rows": (
        "verglichen über 4 Spalten mit 1.200 zufällig gewählten Trainingszeilen"
    ),
    "bounds 1.2 … 3.4 · 16 outliers": "Grenzen 1,2 … 3,4 · 16 Ausreißer",
    "-∞ … 5 · 3 values clipped": "-∞ … 5 · 3 Werte begrenzt",
    "|r| 0.0123": "|r| 0,0123",
    "Cramér's V 0.05": "Cramérs V 0,05",
    "constant": "konstant",
    "|r| = 0.97 with 'b'": "|r| = 0,97 mit 'b'",
    "'yes': 120 → 400 rows": "'yes': 120 → 400 Zeilen",
    "mean 3.2, std 1.1": "Mittelwert 3,2, Standardabweichung 1,1",
    "max |x| 12": "größtes |x| 12",
    "3 values": "3 Werte",
}


@pytest.mark.parametrize(("english", "german"), DETAILS.items())
def test_the_lines_under_a_step_in_german(english, german):
    with translation.override("de"):
        assert messages.translate_detail(english) == german
    with translation.override("en"):
        assert messages.translate_detail(english) == english


def test_the_api_translates_the_lines_under_a_step():
    data = {"reports": [{"details": [{"column": "x", "text": "bounds 1.2 … 3.4 · 16 outliers"}]}]}
    with translation.override("de"):
        translated = messages.translate_response(data)
    assert translated["reports"][0]["details"][0] == {
        "column": "x",
        "text": "Grenzen 1,2 … 3,4 · 16 Ausreißer",
    }


def test_selection_and_balancing_say_whole_sentences_in_german():
    with translation.override("de"):
        assert messages.translate_message(
            "Dropped 2 of 12 features with a variance of at most 0.01: 'a', 'b'."
        ) == (
            "12 Merkmale geprüft, 2 davon mit einer Varianz von höchstens 0,01 entfernt: 'a', 'b'."
        )
        assert (
            messages.translate_message("Kept all 12 features: no pair of features has |r| > 0.95.")
            == "12 Merkmale behalten: Kein Paar von Merkmalen hat |r| > 0,95."
        )
        assert messages.translate_message(
            "Oversampled the training rows to 400 per class: added 5 copies of rows of 2 classes."
        ) == (
            "Trainingszeilen auf 400 je Klasse aufgefüllt (Oversampling): 5 Kopien von Zeilen aus "
            "2 Klassen hinzugefügt."
        )
