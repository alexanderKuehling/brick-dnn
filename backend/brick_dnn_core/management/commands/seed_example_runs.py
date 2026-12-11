"""``python manage.py seed_example_runs [--wait] [--if-enabled]``: make the examples of the
guest demo (example_runs.py).

It creates what is missing and leaves the rest alone, so it can run as often as wanted: the
examples account, the table of field trials with its preparation and dataset, and the example
trainings (queued for the training worker, or started where the web server trains itself; a
failed one is started again). Finished trainings get the explanations the results page shows
first. With ``--if-enabled`` it does nothing unless BRICKDNN_EXAMPLE_RUNS is set: the backend
runs it so when it starts, and the cleanup service once a day (docker-compose.yml).
"""

from __future__ import annotations

from django.core.management.base import BaseCommand, CommandError

from brick_dnn_core import example_runs


class Command(BaseCommand):
    help = (
        "Make the example trainings and the example table that visitors without an account "
        "can look at (once; runs that exist are kept)."
    )

    def add_arguments(self, parser) -> None:
        parser.add_argument(
            "--wait",
            action="store_true",
            help="Wait until the trainings have ended (and explain them).",
        )
        parser.add_argument(
            "--timeout",
            type=float,
            default=3600,
            help="With --wait: give up waiting after this many seconds (default 3600).",
        )
        parser.add_argument(
            "--no-explain",
            action="store_true",
            help="Do not compute the explanations of finished examples.",
        )
        parser.add_argument(
            "--if-enabled",
            action="store_true",
            help="Do nothing unless BRICKDNN_EXAMPLE_RUNS is set.",
        )

    def handle(self, *args, **options) -> None:
        if options["if_enabled"] and not example_runs.enabled():
            if options["verbosity"] > 1:
                self.stdout.write("BRICKDNN_EXAMPLE_RUNS is not set: no examples.")
            return
        try:
            result = example_runs.seed(
                lambda line: self.stdout.write(f"Examples: {line}"),
                wait=options["wait"],
                explain=not options["no_explain"],
                timeout=options["timeout"],
            )
        except example_runs.SeedError as exc:
            raise CommandError(str(exc)) from None
        self.stdout.write(
            f"Examples: {len(result.done)} finished, {len(result.started)} started, "
            f"{len(result.waiting)} waiting, {len(result.skipped)} not possible here; "
            f"{result.explained} explanation(s) computed."
        )
