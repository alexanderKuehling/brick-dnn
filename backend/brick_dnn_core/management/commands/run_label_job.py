"""``python manage.py run_label_job ID``: make the suggestions (or groups …) of a label job.

Started by the web server (without a training worker) or by a training worker, in a process
of its own at a low priority; see brick_dnn_core/labeling_jobs.py.
"""

from __future__ import annotations

from django.core.management.base import BaseCommand

from brick_dnn_core.labeling_jobs import run_job


class Command(BaseCommand):
    help = "Run one labeling job (suggestions of a training, groups …)."

    def add_arguments(self, parser) -> None:
        parser.add_argument("job_id", type=int)

    def handle(self, *args, job_id: int, **options) -> None:
        job = run_job(job_id)
        self.stdout.write(f"Label job {job.pk}: {job.status} {job.message}".strip())
