from rest_framework import serializers
from .models import Branch,Category,Product,UnitOfMeasure,StackMoment

class BranchSerializer(serializers.ModelSerializer):
    class Meta:
        model = Branch
        fields = ['id','name','address','legacy_id']

class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ['name','parent','legacy_id']


class ProductSerializer(serializers.ModelSerializer):
    class Meta:
        model = Product
        fields = ['name','category','base_unit','sku','min_stock','is_active','legacy_id']

class UnitOfMeasureSerializer(serializers.ModelSerializer):
    class Meta:
        model = UnitOfMeasure
        fields = ['name','short_name','legacy_id']


class StackMomentSerializer(serializers.ModelSerializer):
    class Meta:
        model = StackMoment
        fields = ['branch','product','unit','quantity','base_quantity','movement_type',
                  'created_by','create_at','note',
                  ]






