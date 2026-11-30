import { expect, test } from './helpers/fixtures'
import { recordOperation } from './helpers/coverage-store'
import { E2E_FIXTURES } from './helpers/fixtures-data'
import { liveGraphql } from './helpers/graphql'

const CREATE_CATEGORY = `
  mutation CreateProductCategory($input: CreateProductCategoryInput!) {
    createProductCategory(input: $input) { id name code }
  }
`

const UPDATE_CATEGORY = `
  mutation UpdateProductCategory($id: ID!, $input: UpdateProductCategoryInput!) {
    updateProductCategory(id: $id, input: $input) { id name }
  }
`

const DELETE_CATEGORY = `
  mutation DeleteProductCategory($id: ID!) { deleteProductCategory(id: $id) }
`

const CREATE_UOM = `
  mutation CreateUnitOfMeasure($input: CreateUnitOfMeasureInput!) {
    createUnitOfMeasure(input: $input) { id code name isActive }
  }
`

const DEACTIVATE_UOM = `
  mutation DeactivateUnitOfMeasure($code: String!) {
    deactivateUnitOfMeasure(code: $code) { code isActive }
  }
`

const CREATE_WAREHOUSE = `
  mutation CreateWarehouse($input: CreateWarehouseInput!) {
    createWarehouse(input: $input) { id code name }
  }
`

const UPDATE_WAREHOUSE = `
  mutation UpdateWarehouse($id: ID!, $input: UpdateWarehouseInput!) {
    updateWarehouse(id: $id, input: $input) { id name }
  }
`

const DELETE_WAREHOUSE = `
  mutation DeleteWarehouse($id: ID!) { deleteWarehouse(id: $id) }
`

const CREATE_LOCATION = `
  mutation CreateStockLocation($input: CreateStockLocationInput!) {
    createStockLocation(input: $input) { id name completePath }
  }
`

const UPDATE_LOCATION = `
  mutation UpdateStockLocation($id: ID!, $input: UpdateStockLocationInput!) {
    updateStockLocation(id: $id, input: $input) { id name }
  }
`

const DELETE_LOCATION = `
  mutation DeleteStockLocation($id: ID!) { deleteStockLocation(id: $id) }
`

const GET_LOCATIONS = `query GetStockLocations { stockLocations(take: 5) { id code } }`
const GET_QUANTS = `query GetStockQuants { stockQuants(take: 5) { id quantity } }`

const GET_KARDEX = `
  query GetKardex($variantId: ID!) { kardex(variantId: $variantId, take: 5) { id state } }
`

const GET_AVAILABILITY = `
  query GetVariantAvailability($variantId: ID!) {
    inventoryVariantAvailability(variantId: $variantId) { variantId physicalStock reservedStock availableStock }
  }
`

test.describe('Live inventory operations', () => {
  test('covers catalog CRUD, locations and reads', { tag: ['@op'] }, async () => {
    const marker = Date.now()

    const category = await liveGraphql<{ createProductCategory: { id: string; name: string } }>(
      CREATE_CATEGORY,
      { input: { name: `E2E Cat ${marker}`, code: `E2E-${marker}` } }
    )

    recordOperation('CreateProductCategory')
    expect(category.createProductCategory.id).toBeTruthy()

    const updatedCategory = await liveGraphql<{ updateProductCategory: { name: string } }>(
      UPDATE_CATEGORY,
      { id: category.createProductCategory.id, input: { name: `E2E Cat ${marker} updated` } }
    )

    recordOperation('UpdateProductCategory')
    expect(updatedCategory.updateProductCategory.name).toContain('updated')

    const uom = await liveGraphql<{ createUnitOfMeasure: { code: string; isActive: boolean } }>(
      CREATE_UOM,
      { input: { code: `U${String(marker).slice(-6)}`, name: `Unidad ${marker}` } }
    )

    recordOperation('CreateUnitOfMeasure')
    expect(uom.createUnitOfMeasure.code).toBeTruthy()

    const deactivated = await liveGraphql<{ deactivateUnitOfMeasure: { isActive: boolean } }>(
      DEACTIVATE_UOM,
      { code: uom.createUnitOfMeasure.code }
    )

    recordOperation('DeactivateUnitOfMeasure')
    expect(deactivated.deactivateUnitOfMeasure.isActive).toBe(false)

    const warehouse = await liveGraphql<{ createWarehouse: { id: string; code: string } }>(
      CREATE_WAREHOUSE,
      { input: { code: `WH-${marker}`, name: `Warehouse ${marker}` } }
    )

    recordOperation('CreateWarehouse')
    expect(warehouse.createWarehouse.id).toBeTruthy()

    const updatedWarehouse = await liveGraphql<{ updateWarehouse: { name: string } }>(
      UPDATE_WAREHOUSE,
      { id: warehouse.createWarehouse.id, input: { name: `Warehouse ${marker} updated` } }
    )

    recordOperation('UpdateWarehouse')
    expect(updatedWarehouse.updateWarehouse.name).toContain('updated')

    const location = await liveGraphql<{ createStockLocation: { id: string; completePath: string } }>(
      CREATE_LOCATION,
      {
        input: {
          name: `Loc ${marker}`,
          code: `LOC-${marker}`,
          warehouseId: warehouse.createWarehouse.id,
          locationType: 'INTERNAL'
        }
      }
    )

    recordOperation('CreateStockLocation')
    expect(location.createStockLocation.id).toBeTruthy()

    const updatedLocation = await liveGraphql<{ updateStockLocation: { name: string } }>(
      UPDATE_LOCATION,
      { id: location.createStockLocation.id, input: { name: `Loc ${marker} updated` } }
    )

    recordOperation('UpdateStockLocation')
    expect(updatedLocation.updateStockLocation.name).toContain('updated')

    const locations = await liveGraphql<{ stockLocations: Array<{ id: string }> }>(GET_LOCATIONS)

    recordOperation('GetStockLocations')
    expect(locations.stockLocations.length).toBeGreaterThan(0)

    const quants = await liveGraphql<{ stockQuants: Array<{ id: string }> }>(GET_QUANTS)

    recordOperation('GetStockQuants')
    expect(Array.isArray(quants.stockQuants)).toBe(true)

    const kardex = await liveGraphql<{ kardex: Array<{ id: string }> }>(GET_KARDEX, {
      variantId: E2E_FIXTURES.variantId
    })

    recordOperation('GetKardex')
    expect(Array.isArray(kardex.kardex)).toBe(true)

    const availability = await liveGraphql<{
      inventoryVariantAvailability: { variantId: string; physicalStock: string }
    }>(GET_AVAILABILITY, { variantId: E2E_FIXTURES.variantId })

    recordOperation('GetVariantAvailability')
    expect(availability.inventoryVariantAvailability.variantId).toBe(E2E_FIXTURES.variantId)

    const deletedLocation = await liveGraphql<{ deleteStockLocation: boolean }>(DELETE_LOCATION, {
      id: location.createStockLocation.id
    })

    recordOperation('DeleteStockLocation')
    expect(deletedLocation.deleteStockLocation).toBe(true)

    const deletedWarehouse = await liveGraphql<{ deleteWarehouse: boolean }>(DELETE_WAREHOUSE, {
      id: warehouse.createWarehouse.id
    })

    recordOperation('DeleteWarehouse')
    expect(deletedWarehouse.deleteWarehouse).toBe(true)

    const deletedCategory = await liveGraphql<{ deleteProductCategory: boolean }>(DELETE_CATEGORY, {
      id: category.createProductCategory.id
    })

    recordOperation('DeleteProductCategory')
    expect(deletedCategory.deleteProductCategory).toBe(true)
  })
})
