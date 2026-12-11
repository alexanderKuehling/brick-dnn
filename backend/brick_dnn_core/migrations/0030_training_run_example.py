from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("brick_dnn_core", "0029_dataset_fingerprint"),
    ]

    operations = [
        migrations.AddField(
            model_name="trainingrun",
            name="example",
            field=models.CharField(
                blank=True, db_default="", db_index=True, default="", max_length=40
            ),
        ),
    ]
