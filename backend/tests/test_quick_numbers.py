"""The plain numbers in the report of train_table (quick_numbers.py)."""

import pandas as pd
import pytest

from brick_dnn_core.quick_numbers import plain_numbers


def test_two_classes():
    rows = pd.DataFrame(
        {
            "Left": ["Yes"] * 30 + ["No"] * 70,
            "predicted": ["Yes"] * 24 + ["No"] * 6 + ["Yes"] * 16 + ["No"] * 54,
            "predicted_probability": [0.9] * 8 + [0.6] * 16 + [0.1] * 6 + [0.8] * 2 + [0.55] * 14
            + [0.2] * 54,
        }
    )  # fmt: skip
    assert plain_numbers(rows, "Left", ["No", "Yes"]) == (
        "30 of 100 rows (30 %) are Yes. 40 are predicted Yes, 24 of them rightly: 60 % of these "
        "predictions are right, and 80 % of all Yes are found. 78 % of all answers are right; "
        "always answering No gives 70 %. Of the 10 rows with the highest probability 8 are Yes "
        "(80 %)."
    )


def test_two_classes_as_numbers_with_a_frequent_second_one():
    rows = pd.DataFrame({"y": [1, 1, 1, 0], "predicted": ["0", "0", "0", "0"]})
    text = plain_numbers(rows, "y", ["0", "1"])
    assert "3 of 4 rows (75 %) are 1. None is predicted 1." in text
    assert "always answering 1 gives 75 %" in text and "highest probability" not in text
    # Written with decimals or spaces it is the same class.
    rows = pd.DataFrame({"y": [" a", "b ", "b"], "predicted": ["a", "b", "b"]})
    assert "100.0 % of all answers are right" in plain_numbers(rows, "y", ["a", "b"])


def test_more_classes_name_the_most_frequent_mistake():
    rows = pd.DataFrame(
        {"kind": ["a"] * 5 + ["b"] * 3 + ["c"] * 2, "predicted": list("aaaab" + "bbc" + "bb")}
    )
    assert plain_numbers(rows, "kind", ["a", "b", "c"]) == (
        "60 % of 10 answers are right; always answering a gives 50 %. Most frequent mistake: c "
        "taken for b (2 times)."
    )
    # Numbers as names of classes are no amounts.
    digits = pd.DataFrame({"digit": [0, 1, 2, 2], "predicted": [0, 1, 2, 1]})
    assert "75 % of 4 answers are right" in plain_numbers(digits, "digit", ["0", "1", "2"])


def test_amounts_and_their_ceiling():
    truth = [1000 * i for i in range(1, 101)] + [500_001] * 12
    rows = pd.DataFrame({"price": truth, "predicted": [v * 1.1 for v in truth[:100]] + [4e5] * 12})
    text = plain_numbers(rows, "price", None)
    assert text.startswith("Half of the predictions are off by at most 5,650 (10 % of the true")
    assert "one in ten by more than" in text and "% are within 20 % of the true value." in text
    assert "12 rows have exactly the highest value, 500,001: it looks like a ceiling" in text
    assert text.endswith("predictions there are 100,001 too low on average.")


@pytest.mark.parametrize("truth", [[-1.0, 0.0, 2.5, 3.0], [0.1, 0.2, 0.3, 0.4]])
def test_small_amounts_have_no_ceiling(truth):
    rows = pd.DataFrame({"y": truth, "predicted": [v + 0.05 for v in truth]})
    text = plain_numbers(rows, "y", None)
    assert text.startswith("Half of the predictions are off by at most 0.05")
    assert ("of the true value" in text) == (min(truth) > 0) and "ceiling" not in text


def test_what_does_not_fit_together_gives_no_sentence():
    assert plain_numbers(pd.DataFrame({"y": [], "predicted": []}), "y", None) is None
    assert plain_numbers(pd.DataFrame({"y": ["?"], "predicted": [1.0]}), "y", None) is None
    assert plain_numbers(pd.DataFrame({"y": ["x"], "predicted": ["a"]}), "y", ["a", "b"]) is None
    one = pd.DataFrame({"y": ["a", "a"], "predicted": ["a", "b"]})
    assert plain_numbers(one, "y", ["a", "b"]) is None
