from attr.validators import max_len
from django.db import models
from django.conf import settings
# Create your models here.


class Branch(models.Model):
    name = models.CharField(max_length=255)
    address = models.CharField(max_length=255,blank=True)
    legacy_id = models.IntegerField(null=True, blank=True, unique=True)

    def __str__(self):
        return self.name


class Category(models.Model):
    name = models.CharField(max_length=255)
    parent = models.ForeignKey('self',null=True,blank=True,related_name="children",on_delete=models.CASCADE)
    legacy_id = models.IntegerField(null=True, blank=True, unique=True)

    def __str__(self):
        return self.name


class UnitOfMeasure(models.Model):
    name = models.CharField(max_length=50)
    short_name = models.CharField(max_length=10)
    legacy_id = models.IntegerField(null=True, blank=True, unique=True)

    def __str__(self):
        return self.short_name

class Product(models.Model):
    name = models.CharField(max_length=255)
    category = models.ForeignKey(Category,on_delete=models.PROTECT)
    base_unit = models.ForeignKey(UnitOfMeasure,on_delete=models.PROTECT,related_name="+")
    sku = models.CharField(max_length=50,unique=True,blank=True,null=True)
    min_stock = models.DecimalField(max_digits=14,decimal_places=4,default=0)
    is_active = models.BooleanField(default=True)
    legacy_id = models.IntegerField(null=True,blank=True,unique=True)

    def __str__(self):
        return self.name

class ProductUnit(models.Model):
    product = models.ForeignKey(Product,on_delete=models.CASCADE,related_name="units")
    unit = models.ForeignKey(UnitOfMeasure,on_delete=models.PROTECT)
    conversion_factor = models.DecimalField(max_digits=10,decimal_places=4)

    def __str__(self):
        return f'{self.product} - {self.unit}'


class Stack(models.Model):
    branch = models.ForeignKey(Branch,on_delete=models.CASCADE)
    product = models.ForeignKey(Product,on_delete=models.CASCADE)
    quantity = models.DecimalField(max_digits=14,decimal_places=4,default=0)
    class Meta:
        unique_together = ('branch','product')

    def __str__(self):
        return f'{self.branch} - {self.product} : {self.quantity}'

class StackMoment(models.Model):
    class MovementType(models.TextChoices):
        IN = 'IN', 'Kirim',
        OUT = 'OUT','Chiqim'
    branch = models.ForeignKey(Branch,on_delete=models.PROTECT)
    product = models.ForeignKey(Product,on_delete=models.PROTECT)
    unit = models.ForeignKey( UnitOfMeasure,on_delete=models.PROTECT)
    quantity = models.DecimalField(max_digits=14,decimal_places=4)
    base_quantity = models.DecimalField(max_digits=14,decimal_places=4,default=0)
    v = models.CharField(max_length=3,choices=MovementType.choices)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL,on_delete=models.PROTECT)
    created_at = models.DateField(auto_now_add=True)
    note = models.CharField(max_length=255,blank=True)

    def __str__(self):
        return f'{self.get_movement_type_display()} - {self.product}({self.quantity}'

