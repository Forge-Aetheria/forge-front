export function formatRifInput(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
  const prefix = cleaned.charAt(0)

  if (!/^[A-Z]$/.test(prefix)) return cleaned.replace(/\D/g, '').slice(0, 9)

  const digits = cleaned.slice(1).replace(/\D/g, '').slice(0, 9)

  if (!digits) return prefix
  if (digits.length <= 8) return `${prefix}-${digits}`

  return `${prefix}-${digits.slice(0, 8)}-${digits.charAt(8)}`
}
