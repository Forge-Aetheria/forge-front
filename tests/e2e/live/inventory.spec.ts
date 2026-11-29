import { expect, test } from './helpers/fixtures'
import { liveGraphql } from './helpers/graphql'
import { recordOperation } from './helpers/coverage-store'
import { E2E_FIXTURES } from './helpers/fixtures-data'

const CREATE_TEMPLATE = `
  mutation LiveCreateTemplate($input: CreateProductTemplateInput!) {
    createProductTemplate(input: $input) { id name }
  }
`

const UPDATE_TEMPLATE = `
  mutation LiveUpdateTemplate($id: ID!, $input: UpdateProductTemplateInput!) {
    updateProductTemplate(id: $id, input: $input) { id name }
  }
`

const DELETE_TEMPLATE = `
  mutation LiveDeleteTemplate($id: ID!) {
    deleteProductTemplate(id: $id)
  }
`

const GET_TEMPLATE = `
  query LiveGetTemplate($id: ID!) {
    template(id: $id) { id name }
  }
`

test.describe('Live inventory CRUD', () => {
  test('creates, updates, renders and deletes a product template', { tag: ['@op'] }, async ({ page }) => {
    const marker = `E2E${Date.now()}`
    let templateId: string | null = null

    try {
      const created = await liveGraphql<{ createProductTemplate: { id: string; name: string } }>(CREATE_TEMPLATE, {
        input: {
          name: `${marker} Product`,
          categoryId: E2E_FIXTURES.categoryId,
          basePrice: '12.0000',
          productType: 'STORABLE',
          uomCode: 'UNI',
          vatAliquot: 'GENERAL_16',
          canBeSold: true,
          canBePurchased: true,
          variants: [{ sku: marker, standardCost: '6.0000', priceExtra: '0.0000' }]
        }
      })

      recordOperation('CreateProductTemplate')
      templateId = created.createProductTemplate.id
      expect(templateId).toBeTruthy()

      const fetched = await liveGraphql<{ template: { id: string; name: string } }>(GET_TEMPLATE, {
        id: templateId
      })

      recordOperation('GetTemplate')
      expect(fetched.template.name).toContain(marker)

      const updatedName = `${marker} Product Updated`

      await liveGraphql(UPDATE_TEMPLATE, { id: templateId, input: { name: updatedName } })
      recordOperation('UpdateProductTemplate')

      const afterUpdate = await liveGraphql<{ template: { name: string } }>(GET_TEMPLATE, {
        id: templateId
      })

      expect(afterUpdate.template.name).toBe(updatedName)

      await page.goto(`/inventory/products/${templateId}`, { waitUntil: 'domcontentloaded' })
      await expect(page.getByText(updatedName, { exact: false }).first()).toBeVisible({
        timeout: 20_000
      })
    } finally {
      if (templateId) {
        await liveGraphql(DELETE_TEMPLATE, { id: templateId }).catch(() => undefined)
        recordOperation('DeleteProductTemplate')
      }
    }
  })
})
