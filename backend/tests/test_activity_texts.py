"""The agent activity and the approvals in German (activity_texts.py): every sentence the
describers build is translated, stored entries of older versions still show, and the web app
gets them in its language while agents keep English."""

from __future__ import annotations

import re

import pytest
from django.contrib.auth import get_user_model
from django.utils import translation
from rest_framework.test import APIClient

from brick_dnn_core import activity_texts as texts
from brick_dnn_core import agent_activity as activity
from brick_dnn_core import mcp_explain  # noqa: F401 (adds the describers of explanations)
from brick_dnn_core.models import AgentAction

pytestmark = pytest.mark.django_db

User = get_user_model()
PASSWORD = "correct-horse-battery"
GERMAN = {"HTTP_ACCEPT_LANGUAGE": "de-DE,de;q=0.9"}
GRAPH = {
    "nodes": [{"id": "in", "type": "Input"}, {"id": "fc", "type": "Linear"}],
    "edges": [{"source": "in", "target": "fc"}],
}
RUN = "0b5f7b1e-2a6c-4a3e-9d55-0d4c6f0a1b2c"
# English that must not be left in a German sentence.
ENGLISH = re.compile(
    r"\b(?:Could|Saved|Created|Started|Listed|Queued|Checked|Deleted|Looked|network|dataset|"
    r"training run|the|layers?|epochs?|trials?|approved|request|samples?|with|of|on|in the)\b"
)


@pytest.fixture
def ada():
    return User.objects.create_user("ada", email="ada@example.com", password=PASSWORD)


def german(text: str) -> str:
    with translation.override("de"):
        result = texts.summary(text)
    assert result != text, text
    # Names stay as they are.
    assert not ENGLISH.search(re.sub(r"„[^“]*“", "", result)), (text, result)
    return result


def calls():
    """(tool, arguments, result) of every MCP tool, as the describers see them."""
    run = {"id": RUN, "name": "GP 1", "project": 3, "status": "completed", "epochs": 20}
    return [
        ("get_guide", {"topic": "tables"}, []),
        ("list_layer_types", {}, []),
        ("list_examples", {}, []),
        ("analyze_network", {"graph": GRAPH}, {"valid": True, "total_params": 1234}),
        ("analyze_network", {"graph": GRAPH}, {"valid": False, "errors": ["a", "b"]}),
        ("generate_pytorch_code", {"graph": GRAPH}, "import torch"),
        ("list_projects", {}, [{}, {}]),
        ("get_project", {"id": 3}, {"id": 3, "name": "House prices"}),
        ("save_project", {"name": "New", "graph": GRAPH}, {"id": 4, "name": "New"}),
        ("save_project", {"id": 4, "graph": GRAPH}, {"id": 4, "name": "New", "version": 3}),
        ("delete_project", {"id": 4}, {"id": 4, "name": "New"}),
        ("get_training_options", {}, {}),
        (
            "upload_dataset",
            {"name": "iris", "csv": "a,b\n1,2\n", "project_id": 3},
            {"dataset": {"id": 7, "name": "iris"}},
        ),
        (
            "check_training",
            {"graph": GRAPH, "dataset": {"kind": "builtin", "id": "mnist", "name": "MNIST"}},
            {"ok": True},
        ),
        (
            "start_training",
            {"graph": GRAPH, "dataset": {"kind": "random"}, "name": "GP 1"},
            {**run, "status": "running", "family": "neural"},
        ),
        (
            "start_training",
            {"graph": GRAPH, "dataset": {"kind": "upload", "id": 7, "name": "iris"}},
            {
                **run,
                "status": "queued",
                "queue": {"position": 2},
                "tuning": {"trials": 12, "metric": "accuracy"},
            },
        ),
        ("train_table", {"target": "Churn", "train_file": "customers.csv"}, {"command": "curl"}),
        ("train_table", {"model": RUN, "predict_file": "new.csv"}, {"command": "curl"}),
        ("list_training_runs", {}, [{}]),
        (
            "get_training_run",
            {"id": RUN},
            {**run, "status": "running", "epochs_done": 3, "family": "neural"},
        ),
        ("get_training_run", {"id": RUN}, {**run, "metrics": {"test_accuracy": 0.967}}),
        ("stop_training", {"id": RUN}, run),
        ("get_weights_download", {"id": RUN}, {}),
        ("publish_to_huggingface", {"run_id": RUN}, {"repo_id": "ada/gp"}),
        ("predict", {"run_id": RUN, "inputs": [[1, 2], [3, 4]]}, {}),
        ("predict", {"run_id": RUN, "image": "data"}, {}),
        ("set_decision_threshold", {"id": RUN, "threshold": 0.35}, {}),
        (
            "create_ensemble",
            {"members": [RUN, RUN], "name": "Both", "method": "stacking"},
            {"id": RUN, "name": "Both", "status": "queued", "queue": {"position": 1}},
        ),
        ("delete_training_run", {"id": RUN}, {"id": RUN, "name": "GP 1"}),
        ("delete_dataset", {"id": 7}, {"id": 7, "name": "iris"}),
        ("get_approval", {"id": 5}, {"status": "pending"}),
        ("list_approvals", {}, []),
        ("get_dataset", {"id": 7}, {"dataset": {"id": 7, "name": "iris"}}),
        ("create_upload_link", {"purpose": "training_dataset"}, {}),
        ("list_data_sources", {}, []),
        ("get_data_source", {"id": 2}, {"source": {"id": 2, "name": "trials.csv"}}),
        ("import_data", {"url": "https://example.com/a.csv"}, None),
        ("list_data_preps", {}, []),
        ("get_data_prep", {"id": 1}, {"preparation": {"id": 1, "name": "Clean"}}),
        ("list_prep_steps", {}, []),
        ("preview_data_prep", {"id": 1}, {"id": 1, "name": "Clean"}),
        ("get_data_prep_script", {"id": 1}, {"id": 1, "name": "Clean"}),
        ("create_data_prep", {}, {"preparation": {"id": 1, "name": "Clean"}}),
        ("update_data_prep", {"id": 1}, {"preparation": {"id": 1, "name": "Clean"}}),
        ("apply_readiness_fix", {"id": 1}, {"id": 1, "name": "Clean"}),
        ("export_training_dataset", {"id": 1}, {"reused": True, "id": 1, "name": "Clean"}),
        ("export_training_dataset", {"id": 1}, {"id": 1, "name": "Clean"}),
        ("delete_data_prep", {"id": 1}, {"preparation": {"id": 1, "name": "Clean"}}),
        ("delete_data_source", {"id": 2}, {"source": {"id": 2, "name": "trials.csv"}}),
        ("get_usage", {}, {}),
        ("explain_prediction", {"run_id": RUN, "method": "permutation"}, {}),
        ("explain_prediction", {"run_id": RUN}, {}),
        ("get_layer_activations", {"run_id": RUN}, {}),
        ("no_such_tool", {}, {}),
    ]


def test_every_tool_is_described_in_german(ada):
    for tool, args, result in calls():
        described = activity.describe_tool(ada, tool, args, result)
        german(described.summary(True))
        german(described.summary(False))


def test_some_sentences_word_for_word(ada):
    assert (
        german("Saved network “House prices” (#3) with 5 layers, now version 4")
        == "Netz „House prices“ (#3) mit 5 Schichten gespeichert, jetzt Version 4"
    )
    assert german("Could not delete training “GP 1”") == "Fehlgeschlagen: Training „GP 1“ löschen"
    assert (
        german("Checked training “GP 1”: completed, test accuracy 96.7 %")
        == "Training „GP 1“ abgefragt: abgeschlossen, Testgenauigkeit 96,7 %"
    )
    assert (
        german("Queued training “GP 1” on random demo data, 20 epochs, position 3 in the queue")
        == "Training „GP 1“ mit Zufallsdaten in die Warteschlange gestellt, 20 Epochen, "
        "Platz 3 in der Warteschlange"
    )
    assert german("Started a training on a dataset") == "Ein Training mit einem Datensatz gestartet"


def test_labeling_in_german(ada):
    """The tools of mcp_labeling.py and what their approvals ask for."""
    from brick_dnn_core.models import LabelSet

    shapes = LabelSet.objects.create(owner=ada, name="Shapes", kind="images")
    labels = [{"item": "a.png", "value": "circle"}, {"item": "b.png", "value": "square"}]
    for tool, args in (
        ("list_label_sets", {}),
        ("get_label_set", {"id": shapes.pk}),
        ("get_label_items", {"id": shapes.pk}),
        ("propose_labels", {"id": shapes.pk, "labels": labels}),
        ("suggest_labels", {"id": shapes.pk, "run_id": RUN}),
        ("confirm_labels", {"id": shapes.pk, "items": ["a.png"]}),
        ("confirm_labels", {"id": 99999}),
        ("export_labeled_dataset", {"id": shapes.pk}),
        ("delete_label_set", {"id": shapes.pk}),
        ("delete_label_set", {}),
    ):
        described = activity.describe_tool(ada, tool, args, {})
        german(described.summary(True))
        german(described.summary(False))
    assert (
        german(f"Proposed labels for label set “Shapes” (#{shapes.pk}) (2 labels)")
        == f"Kennzeichnungen für Bestand „Shapes“ (#{shapes.pk}) vorgeschlagen (2 Kennzeichnungen)"
    )
    with translation.override("de"):
        assert texts.phrase("Confirm 2 suggestions (good 1, scratch 1) in “Shapes”") == (
            "2 Vorschläge (good 1, scratch 1) in „Shapes“ bestätigen"
        )
        assert texts.phrase("Get suggestions for “Shapes” (about 4.5 CPU min)") == (
            "Vorschläge für „Shapes“ (etwa 4,5 CPU-Min.) abrufen"
        )
        for phrase in (
            "Rename the class “good” to “fine” in “Shapes”",
            "Merge the class “good” into “fine” in “Shapes”",
            "Delete the label set “Shapes”",
        ):
            assert texts.phrase(phrase) != phrase
        for note in (
            "Assistants propose labels; confirming them needs the user's approval.",
            "The estimated CPU time (12 CPU min) is above the 5 CPU min that may be used "
            "without approval.",
        ):
            assert texts.note(note) != note
    german("Confirmed 2 suggestions (good 1, scratch 1) in “Shapes”, approved by you (request #7)")


def test_every_rest_route_is_described_in_german():
    for (route, method), phrase in activity.REST_PHRASES.items():
        kind = activity._route_kind(route)
        what = activity.phrase_of(activity.target(kind, 3, "X"), kind) if kind else ""
        described = activity.Described(phrase.format(object=what))
        german(described.summary(True))
        german(described.summary(False))
    german(activity.Described("call GET some-route").summary(True))


def test_approvals_in_german():
    asked = "Asked for approval to delete training “GP 1” (request #5)"
    assert german(asked) == "Um Freigabe gebeten: Training „GP 1“ löschen (Anfrage #5)"
    german("Deleted training “GP 1”, approved by you (request #5)")
    german("Could not delete training “GP 1”, approved by you (request #5)")
    german("Denied: delete dataset “iris” (#7) (request #6)")
    german(
        "Allowed my script to publish training “GP 1” to Hugging Face as a private model "
        "repository “ada/gp” once, approved by you (request #7)"
    )
    german(
        "Uploaded dataset “iris” (#7); to share dataset “iris” (#7) in network “Houses” (#3) "
        "it asked for approval (request #8)"
    )
    german("Published training “GP 1” to Hugging Face as “ada/gp” (request #7)")
    with translation.override("de"):
        assert texts.phrase("Share dataset “iris” (#7) in network “Houses” (#3)") == (
            "Datensatz „iris“ (#7) in Netz „Houses“ (#3) teilen"
        )
        assert (
            texts.phrase("Create an upload link for “a.csv”, shared in network “Houses” (#3)")
            == "Einen Upload-Link für „a.csv“ (geteilt in Netz „Houses“ (#3)) anlegen"
        )
        assert texts.note("Deleting cannot be undone.") == (
            "Löschen lässt sich nicht rückgängig machen."
        )
        assert texts.note(
            "The estimated CPU time (12 CPU min, roughly 8 CPU min to 1,200 CPU min) is above "
            "the 5 CPU min that trainings may use without approval."
        ) == (
            "Die geschätzte CPU-Zeit (12 CPU-Min., etwa 8 CPU-Min. bis 1.200 CPU-Min.) liegt "
            "über den 5 CPU-Min., die Trainings ohne Freigabe nutzen dürfen."
        )
        assert texts.note(
            "The people in network “Houses” (#3) (nobody else yet, but anyone added later) can "
            "then see dataset “iris” (#7) and train on it."
        ).startswith("Die Personen in Netz „Houses“ (#3) (noch niemand sonst")
        assert (
            texts.note(activity.graph_summary(GRAPH)) == "2 Schichten (Input, Linear), 1 Verbindung"
        )
        assert texts.data_words("the built-in dataset “MNIST”") == (
            "Der mitgelieferte Datensatz „MNIST“"
        )


def test_unknown_sentences_stay_as_they_are():
    with translation.override("de"):
        assert texts.summary("Something an older version wrote") == (
            "Something an older version wrote"
        )
        assert texts.note("A warning of the budget.") == "A warning of the budget."
    with translation.override("en"):
        text = "Deleted training “GP 1”"
        assert texts.summary(text) == text


def test_every_german_verb_has_its_participle():
    with translation.override("de"):
        for phrase in texts.PHRASES:
            german = texts._tr(phrase)
            assert german, phrase
            assert german.rsplit(" ", 1)[-1] in texts.PARTICIPLES, (phrase, german)


def test_the_activity_page_speaks_german(ada):
    AgentAction.objects.create(
        owner=ada,
        source="mcp",
        agent_kind="token",
        agent_id=1,
        agent_name="script",
        tool="delete_training_run",
        summary="Deleted training “GP 1”",
    )
    client = APIClient()
    token = client.post(
        "/api/auth/token/", {"username": "ada", "password": PASSWORD}, format="json"
    ).data["access"]
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
    english = client.get("/api/agent-activity/", HTTP_ACCEPT_LANGUAGE="en").data
    assert english["results"][0]["summary"] == "Deleted training “GP 1”"
    data = client.get("/api/agent-activity/", **GERMAN).data
    assert data["results"][0]["summary"] == "Training „GP 1“ gelöscht"
    # Stored in English: switching back shows English again.
    assert AgentAction.objects.get().summary == "Deleted training “GP 1”"
