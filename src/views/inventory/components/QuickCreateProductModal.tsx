'use client'

import { useEffect, useState } from 'react'

import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'

import type { ProductCategory, ProductTemplate, ProductType } from '@/types/inventoryTypes'
import { createProductTemplate, getProductCategories, getUnitsOfMeasure } from '@/services/inventoryService'
import type { UnitOfMeasure } from '@/services/inventoryService'
import {
  buildQuickCreatePayload,
  validateQuickCreate,
  type QuickCreateErrors
} from '@/views/inventory/utils/quickCreateProductValidation'

interface QuickCreateProductModalProps {
  open: boolean
  initialName?: string
  initialSku?: string
  onClose: () => void
  onCreated: (template: ProductTemplate) => void
}

const PRODUCT_TYPES: Array<{ value: ProductType; label: string }> = [
  { value: 'storable', label: 'Almacenable' },
  { value: 'consumable', label: 'Consumible' },
  { value: 'service', label: 'Servicio' }
]

const QuickCreateProductModal = ({
  open,
  initialName,
  initialSku,
  onClose,
  onCreated
}: QuickCreateProductModalProps) => {
  const [name, setName] = useState('')
  const [sku, setSku] = useState('')
  const [productType, setProductType] = useState<ProductType>('storable')
  const [categoryName, setCategoryName] = useState('')
  const [uomCode, setUomCode] = useState('')
  const [standardCost, setStandardCost] = useState('')
  const [basePrice, setBasePrice] = useState('')

  const [categories, setCategories] = useState<ProductCategory[]>([])
  const [uoms, setUoms] = useState<UnitOfMeasure[]>([])
  const [errors, setErrors] = useState<QuickCreateErrors>({})
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')

  useEffect(() => {
    if (!open) return

    setName(initialName ?? '')
    setSku(initialSku ?? '')
    setSubmitError('')

    const load = async () => {
      const [cats, units] = await Promise.all([getProductCategories(), getUnitsOfMeasure()])

      setCategories(cats.filter(c => c.isActive))
      setUoms(units)

      if (!categoryName && cats.length > 0) setCategoryName(cats[0].name)
      if (!uomCode && units.length > 0) setUomCode(units[0].code)
    }

    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const handleSubmit = async () => {
    const nextErrors = validateQuickCreate({
      name,
      sku,
      productType,
      categoryName,
      uomCode,
      standardCost,
      basePrice
    })

    setErrors(nextErrors)

    if (Object.keys(nextErrors).length > 0) return

    setSubmitting(true)
    setSubmitError('')

    try {
      const created = await createProductTemplate(
        buildQuickCreatePayload({ name, sku, productType, categoryName, uomCode, standardCost, basePrice })
      )

      onCreated(created)
      onClose()
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'No se pudo crear el producto.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onClose={submitting ? undefined : onClose} fullWidth maxWidth='sm'>
      <DialogTitle>Crear nuevo producto</DialogTitle>
      <DialogContent className='flex flex-col gap-3 pt-2'>
        <TextField
          label='Nombre del artículo'
          value={name}
          onChange={e => setName(e.target.value)}
          error={Boolean(errors.name)}
          helperText={errors.name}
          fullWidth
        />
        <TextField
          label='SKU'
          value={sku}
          onChange={e => setSku(e.target.value)}
          error={Boolean(errors.sku)}
          helperText={errors.sku}
          fullWidth
        />
        <TextField
          select
          label='Tipo de producto'
          value={productType}
          onChange={e => setProductType(e.target.value as ProductType)}
          fullWidth
        >
          {PRODUCT_TYPES.map(type => (
            <MenuItem key={type.value} value={type.value}>
              {type.label}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          label='Categoría'
          value={categoryName}
          onChange={e => setCategoryName(e.target.value)}
          error={Boolean(errors.categoryName)}
          helperText={errors.categoryName}
          fullWidth
        >
          {categories.map(cat => (
            <MenuItem key={cat.id} value={cat.name}>
              {cat.name}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          label='Unidad de medida'
          value={uomCode}
          onChange={e => setUomCode(e.target.value)}
          error={Boolean(errors.uomCode)}
          helperText={errors.uomCode}
          fullWidth
        >
          {uoms.map(unit => (
            <MenuItem key={unit.id} value={unit.code}>
              {unit.name}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          label='Costo estándar (USD)'
          value={standardCost}
          onChange={e => setStandardCost(e.target.value)}
          error={Boolean(errors.standardCost)}
          helperText={errors.standardCost}
          fullWidth
        />
        <TextField
          label='Precio base (USD)'
          value={basePrice}
          onChange={e => setBasePrice(e.target.value)}
          error={Boolean(errors.basePrice)}
          helperText={errors.basePrice}
          fullWidth
        />
        {submitError && <span className='text-xs text-[#EF4444]'>{submitError}</span>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={submitting}>
          Cancelar
        </Button>
        <Button onClick={handleSubmit} variant='contained' disabled={submitting}>
          {submitting ? 'Creando…' : 'Crear producto'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

export default QuickCreateProductModal
