import { expect, test } from './helpers/fixtures'
import { liveGraphql } from './helpers/graphql'
import { recordOperation } from './helpers/coverage-store'

const CREATE_PARTNER = `
  mutation LiveCreatePartner($input: CreatePartnerInput!) {
    createPartner(input: $input) { id legalName docNumber }
  }
`

const GET_PARTNER = `
  query LiveGetPartner($id: ID!) {
    partner(id: $id) { id legalName email }
  }
`

const UPDATE_PARTNER = `
  mutation LiveUpdatePartner($id: ID!, $input: UpdatePartnerInput!) {
    updatePartner(id: $id, input: $input) { id legalName }
  }
`

const REMOVE_PARTNER = `
  mutation LiveRemovePartner($id: ID!) {
    removePartner(id: $id) { id deletedAt }
  }
`

test.describe('Live contacts CRUD', () => {
  test('creates, updates, renders and removes a partner', { tag: ['@op'] }, async ({ page }) => {
    const marker = `E2E-${Date.now()}`
    const docNumber = `9${Date.now().toString().slice(-7)}`
    let partnerId: string | null = null

    try {
      const created = await liveGraphql<{
        createPartner: { id: string; legalName: string; docNumber: string }
      }>(CREATE_PARTNER, {
        input: {
          docType: 'V',
          docNumber,
          legalName: `${marker} Cliente C.A.`,
          fiscalAddress: 'Caracas, Venezuela',
          phone: '02121234567',
          email: `cliente-${docNumber}@forge.test`,
          customerProfile: {
            paymentCondition: 'CASH',
            creditDays: 0,
            creditLimit: '0',
            currency: 'USD'
          }
        }
      })

      recordOperation('CreatePartner')
      partnerId = created.createPartner.id
      expect(created.createPartner.legalName).toContain(marker)

      const fetched = await liveGraphql<{ partner: { id: string; legalName: string } }>(GET_PARTNER, { id: partnerId })

      recordOperation('GetPartner')
      expect(fetched.partner.legalName).toContain(marker)

      const updatedName = `${marker} Cliente Actualizado C.A.`

      await liveGraphql(UPDATE_PARTNER, { id: partnerId, input: { legalName: updatedName } })
      recordOperation('UpdatePartner')

      const afterUpdate = await liveGraphql<{ partner: { legalName: string } }>(GET_PARTNER, {
        id: partnerId
      })

      expect(afterUpdate.partner.legalName).toBe(updatedName)

      await page.goto(`/contacts/${partnerId}`, { waitUntil: 'domcontentloaded' })
      await expect(page.getByText(updatedName, { exact: false }).first()).toBeVisible({
        timeout: 20_000
      })
    } finally {
      if (partnerId) {
        await liveGraphql(REMOVE_PARTNER, { id: partnerId }).catch(() => undefined)
        recordOperation('RemovePartner')
      }
    }
  })
})
