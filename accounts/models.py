from django.contrib.auth.models import AbstractUser
from django.db import models

# Create your models here.
class User(AbstractUser):
    class Role(models.TextChoices):
        ADMIN = 'ADMIN', 'Admin'
        WAREHOUSE = 'WAREHOUSE', 'Omborchi'
        SALES = 'SALES', 'Sotuvchi'
        ACCOUNTANT = 'ACCOUNTANT', 'buxgalter'


    role = models.CharField(max_length=20,choices=Role.choices)

    def __str__(self):
        return self.username

