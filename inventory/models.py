from django.db import models
from django.conf import settings
# Create your models here.


class Branch(models.Model):
    name = models.CharField(max_length=255)
    address = models.CharField(max_length=255,blank=True)

    def __str__(self):
        return self.name


class Category(models.Model):
    name = models.CharField(max_length=255)
    parent = models.ForeignKey('self',null=True,blank=True,related_name="children",on_delete=models.CASCADE)

    def __str__(self):
        return self.name


class UnitOfMeasure(models.Model):
    name = models.CharField(max_length=50)
    short_name = models.CharField(max_length=10)

    def __str__(self):
        return self.short_name

class Product(models.Model):
    name = models.CharField(max_length=255)
    category = models.ForeignKey(Category,on_delete=models.PROTECT)
    base_unit = models.ForeignKey(UnitOfMeasure,on_delete=models.PROTECT,related_name="+")
    sku = models.CharField(max_length=50,unique=True,blank=True,null=True)

    def __str__(self):
        return self.name


