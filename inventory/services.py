import decimal
from decimal import Decimal
from django.db import transaction
from rest_framework.exceptions import ValidationError
from .models import ProductUnit,Stack,StackMoment


def get_conversion_factor(product,unit):
    if unit == product.base_unit:
        return decimal('1')
    try:
        return ProductUnit.objects.get(product=product,unit=unit).conversion_factor
    except ProductUnit.DoesNotExist:
        return ValidationError({'unit': "Bu mahsulot uchun bunday o'lchov birligi belgilanmagan"})

@transaction.atomic
def create_movement(*, branch,product,unit,quantity,movement_type,user,note=''):
    if quantity <= 0:
        raise ValidationError({'quantity': "Miqdor 0 dan katta bolishi kerak"})
    base_quantity = quantity * get_conversion_factor(product,unit)
    stock, _ = Stack.objects.get_or_create(branch=branch,product=product)
    stock = Stack.objects.select_for_update().get(pk=stock.pk)

    if movement_type == StackMoment.MovementType.OUT:
        if stock.quantity < base_quantity:
            raise ValidationError(
                {'quantity': f"Qoldiq yetarli emas (asosiy birlikda: {stock.quantity})"}
            )
        stock.quantity -= base_quantity

    else:
        stock.quantity += base_quantity
    stock.save(update_fields=['quantity'])

    return StackMoment.objects.create(
        branch=branch,product=product,unit=unit,quantity=quantity,
        base_quantity=base_quantity,movement_type=movement_type,
        create_by=user,note=note, 
    )