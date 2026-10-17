from django.shortcuts import render
from .models import Branch,Category,Product,UnitOfMeasure
from .serializers import BranchSerializer,CategorySerializer,ProductSerializer,UnitOfMeasureSerializer
from rest_framework import viewsets
from rest_framework.filters import SearchFilter
from accounts.permissions import IsAdmin,IsWarehouse


class BranchViewsSet(viewsets.ModelViewSet):
    queryset = Branch.objects.all()
    serializer_class = BranchSerializer
    permission_classes = [IsAdmin]


class CategoryViewsSet(viewsets.ModelViewSet):
    queryset = Category.objects.all()
    serializer_class = CategorySerializer
    permission_classes = [IsWarehouse | IsAdmin]

class ProductViewsSet(viewsets.ModelViewSet):
    queryset = Product.objects.all()
    serializer_class = ProductSerializer
    permission_classes = [IsAdmin | IsWarehouse]
    filter_backends = [SearchFilter]
    search_fields = ['name']


class UnitOfMeasureViewsSet(viewsets.ModelViewSet):
    queryset = UnitOfMeasure.objects.all()
    serializer_class = UnitOfMeasureSerializer
    permission_classes = [IsAdmin | IsWarehouse]
    filter_backends = [SearchFilter]
    search_fields = ['name','category__name']


