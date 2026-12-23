"""Agents start trainings without sending everything again: a saved network by its id, a run
with other settings (like_run), and the weights without the code."""

# ruff: noqa: F811 (the fixtures are imported)

from __future__ import annotations

import pytest

from brick_dnn_core.models import AgentAction, ApprovalRequest, Project, TrainingRun

from .test_approvals import (  # noqa: F401 (fixtures)
    ada,
    agent,
    approve,
    controlled,
    limits,
    waiting,
    web,
)
from .test_mcp_tools import (  # noqa: F401 (fixtures)
    DEMO_GRAPH,
    QUICK,
    RANDOM,
    error_of,
    finished_run,
    mcps,
    ok,
    start_run,
    team,
    training_dir,
    wait_until_done,
)

pytestmark = pytest.mark.django_db


def started(client, **arguments) -> TrainingRun:
    """The run that start_training starts, once it is done (one training runs at a time)."""
    run = ok(client, "start_training", **arguments)
    wait_until_done(client, run["id"])
    return TrainingRun.objects.get(pk=run["id"])


def test_a_saved_network_is_trained_by_its_id(team, mcps, training_dir):
    project, _ = team
    checked = ok(mcps["cy"], "check_training", project_id=project.pk, dataset=RANDOM)
    assert checked["ok"] is True
    run = started(mcps["bob"], project_id=project.pk, dataset=RANDOM, config=QUICK)
    assert run.graph == project.graph and run.project_id == project.pk

    # A graph that is given counts; a network the user cannot open is not found.
    graph = {**DEMO_GRAPH, "nodes": [*DEMO_GRAPH["nodes"]]}
    graph["nodes"][-1] = {**graph["nodes"][-1], "name": "Last"}
    run = started(
        mcps["ada"],
        project_id=project.pk,
        graph=graph,
        dataset=RANDOM,
        config=QUICK,
    )
    assert run.graph["nodes"][-1]["name"] == "Last"
    assert "No such project" in error_of(
        mcps["eve"], "check_training", project_id=project.pk, dataset=RANDOM
    )
    text = error_of(mcps["ada"], "start_training", project_id=project.pk)
    assert "Missing argument: dataset." in text and "like_run" in text
    assert "Missing argument: graph, dataset." in error_of(mcps["ada"], "check_training")


def test_a_run_is_repeated_with_other_settings(team, mcps, training_dir):
    project, _ = team
    first = start_run(mcps["ada"], project.pk, name="First")
    wait_until_done(mcps["ada"], first)
    before = TrainingRun.objects.get(pk=first)

    checked = ok(mcps["cy"], "check_training", like_run=first, config={"epochs": 5})
    assert checked["ok"] is True
    changes = {"epochs": 5, "lr_schedule": "cosine", "optimizer": None}
    run = started(mcps["bob"], like_run=first, config=changes)
    after = run
    assert after.graph == before.graph and after.dataset == before.dataset
    assert after.project_id == project.pk and after.name == "First"
    expected = {**before.config, "epochs": 5, "lr_schedule": "cosine", "optimizer": "adam"}
    assert after.config == expected

    # Other parts are replaced as a whole. A viewer trains outside the shared network.
    run = started(mcps["cy"], like_run=first, graph=DEMO_GRAPH, name="Mine")
    mine = run
    assert mine.name == "Mine" and mine.project_id is None and mine.config == before.config

    assert "No such" in error_of(mcps["eve"], "start_training", like_run=first)
    assert "'config' must be an object" in error_of(
        mcps["ada"], "start_training", like_run=first, config=[1]
    )
    action = AgentAction.objects.filter(tool="start_training", outcome="ok").order_by("pk").last()
    assert "Mine" in action.summary


def test_searches_are_repeated_too(team, mcps, training_dir):
    first = start_run(mcps["ada"])
    wait_until_done(mcps["ada"], first)
    tuning = {"trials": 3, "space": {"learning_rate": [0.001, 0.01]}}
    TrainingRun.objects.filter(pk=first).update(tuning=tuning)
    checked = ok(mcps["ada"], "check_training", like_run=first)
    assert checked["ok"] is True
    run = started(mcps["ada"], like_run=first, tuning=None)
    assert run.tuning is None
    run = started(mcps["ada"], like_run=first)
    assert run.tuning["space"] == tuning["space"]


@pytest.mark.parametrize("kind", ["ensemble", "external"])
def test_only_trainings_here_can_be_repeated(team, mcps, training_dir, kind):
    first = start_run(mcps["ada"])
    wait_until_done(mcps["ada"], first)
    TrainingRun.objects.filter(pk=first).update(kind=kind)
    text = error_of(mcps["ada"], "start_training", like_run=first)
    assert "Only trainings of a network on this server can be repeated" in text


def test_the_approval_holds_what_will_run(ada, web, controlled):
    """What the user approves is trained, also if the network changes before they do."""
    project = Project.objects.create(owner=ada, name="Net", graph=DEMO_GRAPH)
    client, _ = agent(ada)
    arguments = {"project_id": project.pk, "dataset": RANDOM, "config": QUICK, "name": "Big"}
    request = waiting(client, "start_training", **arguments)
    stored = ApprovalRequest.objects.get(pk=request["id"])
    assert stored.arguments == {**arguments, "graph": DEMO_GRAPH}
    assert stored.details["network"].startswith("4 layers")
    project.graph = {"version": 1, "nodes": [], "edges": []}
    project.save()
    assert approve(web, request["id"])["status"] == "executed"
    run = TrainingRun.objects.get()
    assert run.graph == DEMO_GRAPH and run.project_id == project.pk

    again = waiting(client, "start_training", like_run=str(run.pk), config={"epochs": 7})
    stored = ApprovalRequest.objects.get(pk=again["id"])
    assert "like_run" not in stored.arguments
    assert stored.arguments["graph"] == DEMO_GRAPH and stored.arguments["dataset"] == RANDOM
    assert stored.arguments["config"] == {**run.config, "epochs": 7}


def test_weights_without_the_code(team, mcps, training_dir):
    run_id = finished_run(mcps["ada"])
    full = ok(mcps["ada"], "get_weights_download", id=run_id)
    short = ok(mcps["ada"], "get_weights_download", id=run_id, include_code=False)
    assert "class NeuralNetwork" in full["model_code"]
    assert not {"model_code", "model_code_filename", "how_to_use"} & set(short)
    assert short["filename"] == full["filename"] and short["url"].startswith("http")
    assert not any("model_code" in note for note in short["notes"])


def test_the_options_name_the_new_settings(team, mcps):
    options = ok(mcps["ada"], "get_training_options")
    assert options["lr_schedule"] == "constant, cosine, one_cycle, step"
    assert "flip_horizontal, flip_vertical, rotate (max. 180, 15)" in options["augment"]
