import django.db.models.deletion
from django.db import migrations, models

from accounts.permissions import DEFAULT_ROLES


def seed_roles_and_migrate_users(apps, schema_editor):
    Role = apps.get_model('accounts', 'Role')
    User = apps.get_model('accounts', 'User')

    roles_by_name = {}
    for role_data in DEFAULT_ROLES:
        name = role_data['name']
        defaults = {k: v for k, v in role_data.items() if k != 'name'}
        role, _ = Role.objects.get_or_create(name=name, defaults=defaults)
        roles_by_name[name] = role

    legacy_map = {
        'ADMIN': roles_by_name['Admin'],
        'DIRECTOR': roles_by_name['Admin'],
        'WAREHOUSE': roles_by_name['Omborchi'],
        'HEAD_WAREHOUSE': roles_by_name['Omborchi'],
        'SELLER': roles_by_name['Shartnomachi'],
        'SALES': roles_by_name['Shartnomachi'],
    }

    for user in User.objects.all():
        legacy_value = (user.legacy_role or '').strip().upper()
        mapped_role = legacy_map.get(legacy_value)
        if mapped_role is None and user.is_superuser:
            mapped_role = roles_by_name['Admin']
        if mapped_role is not None:
            user.role = mapped_role
            user.save(update_fields=['role'])


def reverse_noop(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0002_user_branch_user_extra_permissions_alter_user_role'),
    ]

    operations = [
        migrations.CreateModel(
            name='Role',
            fields=[
                (
                    'id',
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name='ID',
                    ),
                ),
                ('name', models.CharField(max_length=100, unique=True)),
                ('description', models.CharField(blank=True, max_length=255)),
                ('permissions', models.JSONField(blank=True, default=list)),
                ('can_view_all_branches', models.BooleanField(default=False)),
                ('is_admin', models.BooleanField(default=False)),
                ('is_system', models.BooleanField(default=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
            ],
            options={
                'ordering': ['id'],
            },
        ),
        migrations.AddField(
            model_name='user',
            name='phone',
            field=models.CharField(blank=True, max_length=30),
        ),
        migrations.AddField(
            model_name='user',
            name='revoked_permissions',
            field=models.JSONField(blank=True, default=list),
        ),
        migrations.RenameField(
            model_name='user',
            old_name='role',
            new_name='legacy_role',
        ),
        migrations.AddField(
            model_name='user',
            name='role',
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name='users',
                to='accounts.role',
            ),
        ),
        migrations.RunPython(seed_roles_and_migrate_users, reverse_noop),
        migrations.RemoveField(
            model_name='user',
            name='legacy_role',
        ),
    ]
