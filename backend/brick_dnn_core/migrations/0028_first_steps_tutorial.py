import django.utils.timezone
from django.db import migrations, models


def mark_existing_accounts(apps, schema_editor):
    """Accounts that exist already never get the first-steps tutorial: only new sign-ups do."""
    UserProfile = apps.get_model("brick_dnn_core", "UserProfile")
    UserProfile.objects.filter(tutorial_completed_at__isnull=True).update(
        tutorial_completed_at=django.utils.timezone.now()
    )


class Migration(migrations.Migration):

    dependencies = [
        ("brick_dnn_core", "0027_training_run_cores"),
    ]

    operations = [
        migrations.AddField(
            model_name="userprofile",
            name="tutorial_completed_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.RunPython(mark_existing_accounts, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="userprofile",
            name="tutorial_completed_at",
            field=models.DateTimeField(
                blank=True,
                default=django.utils.timezone.now,
                help_text="When the first-steps tutorial ended. Empty: it starts at the next "
                "login (staff members never get it).",
                null=True,
            ),
        ),
        migrations.AddField(
            model_name="userprofile",
            name="tutorial_exit",
            field=models.CharField(
                blank=True,
                choices=[
                    ("completed", "Completed"),
                    ("skipped", "Skipped the last section"),
                    ("connect_agent", "Left to connect an AI agent"),
                ],
                default="",
                max_length=20,
            ),
        ),
    ]
