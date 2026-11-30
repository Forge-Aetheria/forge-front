import type { ProductTemplate, ProductType } from '@/types/inventoryTypes'

export interface QuickCreateProductForm {
  name: string
  sku: string
  productType: ProductType
  categoryName: string
  uomCode: string
  standardCost: string
  basePrice: string
}

export type QuickCreateErrorField =
  | 'name'
  | 'sku'
  | 'categoryName'
  | 'uomCode'
  | 'standardCost'
  | 'basePrice'

export type QuickCreateErrors = Partial<Record<QuickCreateErrorField, string>>

const toNumber = (value: string): number => {
  const normalized = value.trim().replace(',', '.')

  if (normalized === '') return 0

  return Number(normalized)
}

/** Validation rules mirrored from `InventoryDetailView` for the quick-create flow. */
export function validateQuickCreate(form: QuickCreateProductForm): QuickCreateErrors {
  const errors: QuickCreateErrors = {}

  if (!form.name.trim()) errors.name = 'El nombre del artículo es obligatorio'
  if (!form.sku.trim()) errors.sku = 'El SKU es obligatorio'
  if (!form.categoryName) errors.categoryName = 'Seleccione una categoría'
  if (!form.uomCode) errors.uomCode = 'Seleccione o cree una unidad de medida antes de guardar'

  const cost = toNumber(form.standardCost)

  if (form.standardCost.trim() !== '' && (!Number.isFinite(cost) || cost < 0)) {
    errors.standardCost = 'El costo estándar debe ser un número mayor o igual a 0'
  }

  const price = toNumber(form.basePrice)

  if (form.basePrice.trim() !== '' && (!Number.isFinite(price) || price < 0)) {
    errors.basePrice = 'El precio base debe ser un número mayor o igual a 0'
  }

  return errors
}

/** Builds the same `ProductTemplate` payload shape the canonical create flow uses. */
export function buildQuickCreatePayload(
  form: QuickCreateProductForm
): Omit<ProductTemplate, 'id' | 'createdAt' | 'updatedAt'> {
  const sku = form.sku.trim().toUpperCase()
  const cost = Math.max(toNumber(form.standardCost), 0)
  const price = Math.max(toNumber(form.basePrice), 0)

  return {
    name: form.name.trim(),
    defaultCode: sku,
    productType: form.productType,
    uomCode: form.uomCode,
    categoryName: form.categoryName,
    tags: [],
    canBeSold: true,
    canBePurchased: true,
    standardCost: cost,
    basePrice: price,
    attributes: [],
    variants: [
      {
        id: `var-${Date.now()}-1`,
        templateId: '',
        sku,
        barcode: undefined,
        combinationValues: [],
        costPrice: cost,
        priceExtra: 0,
        physicalStock: 0,
        reservedStock: 0,
        availableStock: 0
      }
    ]
  }
}
