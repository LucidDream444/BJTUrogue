from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("feedback", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="feedbackticket",
            name="guest_submitted",
            field=models.BooleanField(default=False, verbose_name="游客提交"),
        ),
    ]
