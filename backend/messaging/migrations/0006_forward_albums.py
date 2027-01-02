from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("messaging", "0005_remove_groupmessage_group_message_not_empty_and_more"),
    ]
    operations = [
        migrations.AddField(model_name=model, name=name, field=field)
        for model in ("personalmessage", "groupmessage")
        for name, field in [
            ("is_forwarded", models.BooleanField(default=False)),
            ("album_id", models.UUIDField(null=True, blank=True)),
        ]
    ]
