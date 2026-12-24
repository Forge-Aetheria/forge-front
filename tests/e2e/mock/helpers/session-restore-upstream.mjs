import { createServer } from 'node:http'

const port = Number(process.argv[2])

createServer(async (request, response) => {
  const send = (status, payload) => {
    response.writeHead(status, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(payload))
  }

  if (request.method === 'GET' && request.url === '/health') return send(200, { ok: true })
  if (request.method !== 'POST' || request.url !== '/graphql') return send(404, {})

  try {
    const chunks = []

    for await (const chunk of request) chunks.push(chunk)

    const { query, variables } = JSON.parse(Buffer.concat(chunks).toString())

    if (!query.includes('mutation RefreshSession')) return send(400, { error: 'Unexpected operation' })

    const refreshToken = variables.input.refreshToken

    if (refreshToken === 'restore-unavailable') return send(503, {})

    if (refreshToken !== 'restore-valid') {
      return send(200, { errors: [{ extensions: { code: 'INVALID_OR_EXPIRED_TOKEN' } }] })
    }

    const expiresIn = 3600
    const expiresAt = Math.floor(Date.now() / 1000) + expiresIn
    const payload = Buffer.from(JSON.stringify({ sub: 'restore-user', exp: expiresAt })).toString('base64url')

    return send(200, {
      data: {
        refreshSession: {
          accessToken: `eyJhbGciOiJIUzI1NiJ9.${payload}.rotated-fixture`,
          refreshToken: 'restore-rotated',
          expiresAt,
          expiresIn,
          tokenType: 'bearer'
        }
      }
    })
  } catch {
    return send(400, { error: 'Invalid request' })
  }
}).listen(port, '127.0.0.1')
