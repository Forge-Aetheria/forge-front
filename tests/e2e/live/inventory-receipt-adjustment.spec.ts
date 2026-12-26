import { randomUUID } from 'node:crypto'

import {
  GET_KARDEX_QUERY,
  GET_VARIANT_AVAILABILITY_QUERY,
  GET_WAREHOUSE_OPERATION_QUERY,
  VALIDATE_WAREHOUSE_OPERATION_MUTATION
} from '../../../src/graphql/inventory.gql'
import { recordOperation, recordView } from './helpers/coverage-store'
import { test, expect } from './helpers/fixtures'
import { E2E_FIXTURES } from './helpers/fixtures-data'
import { liveGraphql, LIVE_ENDPOINT, storedAccessToken } from './helpers/graphql'

const { variantId, locationId } = E2E_FIXTURES

interface Adjustment {
  id: string
  code: string
  adjustmentState: string
}

interface Receipt {
  id: string
  code: string
  status: string
  lines: Array<{ id: string; processedQty: string }>
}

interface Availability {
  physicalStock: string
  reservedStock: string
  availableStock: string
  quants: Array<{ locationId: string; quantity: string; reservedQuantity: string }>
}

interface Movement {
  id: string
  moveType: string
  state: string
  quantity: string
  referenceDoc: string | null
  locationDst: { id: string }
  valuations: Array<{ quantity: string }>
}

async function inventorySnapshot() {
  const [{ inventoryVariantAvailability: availability }, { kardex }] = await Promise.all([
    liveGraphql<{ inventoryVariantAvailability: Availability }>(GET_VARIANT_AVAILABILITY_QUERY, { variantId }),
    liveGraphql<{ kardex: Movement[] }>(GET_KARDEX_QUERY, { variantId })
  ])

  recordOperation('GetVariantAvailability')
  recordOperation('GetKardex')

  const quant = availability.quants.find(entry => entry.locationId === locationId)

  expect(quant, 'existencias en la ubicación del fixture').toBeDefined()

  return {
    physical: Number(availability.physicalStock),
    reserved: Number(availability.reservedStock),
    available: Number(availability.availableStock),
    locationStock: Number(quant?.quantity),
    locationReserved: Number(quant?.reservedQuantity),
    kardex: kardex.sort((a, b) => a.id.localeCompare(b.id))
  }
}

type Snapshot = Awaited<ReturnType<typeof inventorySnapshot>>

function expectStockDelta(before: Snapshot, after: Snapshot, delta: number) {
  expect(after.physical).toBe(before.physical + delta)
  expect(after.available).toBe(before.available + delta)
  expect(after.locationStock).toBe(before.locationStock + delta)
  expect(after.reserved).toBe(before.reserved)
  expect(after.locationReserved).toBe(before.locationReserved)
}

function expectKardexEntry(before: Snapshot, after: Snapshot, reference: string, type: string, quantity: number) {
  const newEntries = after.kardex.filter(entry => !before.kardex.some(previous => previous.id === entry.id))

  expect(newEntries).toHaveLength(1)
  expect(newEntries[0]).toMatchObject({
    referenceDoc: reference,
    moveType: type,
    state: 'DONE',
    locationDst: { id: locationId }
  })
  expect(Number(newEntries[0].quantity)).toBe(quantity)
  expect(newEntries[0].valuations.map(layer => Number(layer.quantity))).toEqual([Math.abs(quantity)])
  expect(after.kardex.filter(entry => entry.id !== newEntries[0].id)).toEqual(before.kardex)
}

test('TICK-011 / TICK-107: una recepción y un ajuste desde la UI actualizan existencias y kardex; un exceso no altera el saldo', async ({
  page, request
}, testInfo) => {
  const initial = await inventorySnapshot()
  const receivedQuantity = 5
  const adjustmentDelta = -2

  // 1. Crear recepción desde la interfaz (envía targetLocationId y programa fuera de DRAFT)
  await page.goto('/inventory/operations/receipts/create')
  await page.getByLabel('Proveedor / Tercero').fill(E2E_FIXTURES.supplierLegalName)

  const receiptProductInput = page.getByPlaceholder('Seleccionar artículo...').first()

  await receiptProductInput.click()
  await receiptProductInput.fill(E2E_FIXTURES.variantSku)
  await page.getByRole('option', { name: new RegExp(E2E_FIXTURES.variantSku) }).first().click()

  const qtyInput = page.locator('table tbody tr').first().locator('input').last()

  await qtyInput.fill(String(receivedQuantity))

  const createReceiptResponsePromise = page.waitForResponse(
    res =>
      res.url().includes('/graphql') &&
      res.request().method() === 'POST' &&
      (res.request().postData() ?? '').includes('CreateWarehouseOperation')
  )

  const scheduleReceiptResponsePromise = page.waitForResponse(
    res =>
      res.url().includes('/graphql') &&
      res.request().method() === 'POST' &&
      (res.request().postData() ?? '').includes('ScheduleWarehouseOperation')
  )

  await page.getByRole('button', { name: 'Guardar', exact: true }).click()

  const createReceiptBody = (await (await createReceiptResponsePromise).json()) as {
    data?: { createWarehouseOperation: Receipt }
  }

  const scheduleReceiptBody = (await (await scheduleReceiptResponsePromise).json()) as {
    data?: { scheduleWarehouseOperation: Receipt }
  }

  const receipt = scheduleReceiptBody.data?.scheduleWarehouseOperation ?? createReceiptBody.data?.createWarehouseOperation

  expect(receipt, 'recepción creada y programada desde UI').toBeDefined()
  recordOperation('CreateWarehouseOperation')
  recordView('/inventory/operations/receipts/create')

  expect(['PENDING', 'WAITING', 'READY']).toContain(receipt!.status)
  expect(await inventorySnapshot()).toEqual(initial)

  // 2. Guardia negativa: exceso de recepción no altera existencias ni kardex
  const rejection = await request.post(LIVE_ENDPOINT, {
    headers: { Authorization: `Bearer ${storedAccessToken()}` },
    data: {
      query: VALIDATE_WAREHOUSE_OPERATION_MUTATION,
      variables: {
        input: {
          operationId: receipt!.id,
          idempotencyKey: randomUUID(),
          lines: [{ lineId: receipt!.lines[0].id, processedQty: String(receivedQuantity + 1) }]
        }
      }
    }
  })

  expect(rejection.ok()).toBe(true)
  expect(await rejection.json()).toMatchObject({
    errors: [{ extensions: { code: 'OVER_RECEIPT' } }]
  })
  const afterRejection = await inventorySnapshot()

  expect(afterRejection).toEqual(initial)

  const { warehouseOperation: unchangedOrder } = await liveGraphql<{ warehouseOperation: Receipt }>(
    GET_WAREHOUSE_OPERATION_QUERY, { id: receipt!.id }
  )

  recordOperation('GetWarehouseOperation')
  expect(unchangedOrder.status).toBe(receipt!.status)
  expect(Number(unchangedOrder.lines[0].processedQty)).toBe(0)

  // 3. Validar recepción desde la interfaz (+5 unidades)
  await page.goto(`/inventory/operations/receipts/${receipt!.id}`)
  await page.getByRole('button', { name: 'Validar', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: /Sí, Validar Recepción/i }).click()
  await expect(page.getByText('Realizado', { exact: true })).toBeVisible()
  recordView('/inventory/operations/receipts/:id')
  const afterReceipt = await inventorySnapshot()

  expectStockDelta(initial, afterReceipt, receivedQuantity)
  expectKardexEntry(initial, afterReceipt, receipt!.code, 'INCOMING', receivedQuantity)

  // 4. Crear y aplicar ajuste desde la interfaz con motivo CONTEO_FISICO (-2 unidades)
  await page.goto('/inventory/adjustments')
  await page.getByRole('button', { name: 'Nuevo', exact: true }).click()

  const skuInput = page.getByPlaceholder('Buscar producto o SKU...')

  await skuInput.click()
  await skuInput.fill(E2E_FIXTURES.variantSku)
  await page.getByRole('option', { name: new RegExp(E2E_FIXTURES.variantSku) }).first().click()

  const countedInput = page.locator('table tbody tr').first().locator('input[type="number"]')

  await countedInput.fill(String(afterReceipt.locationStock + adjustmentDelta))

  const applyAdjustmentResponsePromise = page.waitForResponse(
    res =>
      res.url().includes('/graphql') &&
      res.request().method() === 'POST' &&
      (res.request().postData() ?? '').includes('ApplyInventoryAdjustment')
  )

  await countedInput.press('Enter')

  const applyAdjustmentBody = (await (await applyAdjustmentResponsePromise).json()) as {
    data?: { applyInventoryAdjustment: Adjustment }
  }

  const adjustment = applyAdjustmentBody.data?.applyInventoryAdjustment

  expect(adjustment, 'ajuste aplicado desde UI').toBeDefined()
  recordOperation('CreateInventoryAdjustment')
  recordOperation('ApplyInventoryAdjustment')
  expect(adjustment!.adjustmentState).toBe('APPLIED')
  await expect(page.getByText(adjustment!.code, { exact: true })).toBeVisible()
  recordView('/inventory/adjustments')

  const afterAdjustment = await inventorySnapshot()

  expectStockDelta(afterReceipt, afterAdjustment, adjustmentDelta)
  expectKardexEntry(afterReceipt, afterAdjustment, adjustment!.code, 'ADJUSTMENT', adjustmentDelta)

  // 5. Verificar que ambos movimientos aparecen en la pantalla de Kárdex
  await page.goto('/inventory/kardex')
  await expect(page.getByText(receipt!.code, { exact: true }).first()).toBeVisible()
  await expect(page.getByText(adjustment!.code, { exact: true }).first()).toBeVisible()
  recordView('/inventory/kardex')

  for (const path of ['/inventory/operations', '/inventory/operations/receipts']) {
    await page.goto(path)
    await expect(page.getByText(receipt!.code, { exact: true })).toBeVisible()
    recordView(path)
  }

  await testInfo.attach('inventory-balances-and-kardex', {
    body: JSON.stringify({ initial, afterRejection, afterReceipt, afterAdjustment }, null, 2),
    contentType: 'application/json'
  })
})
