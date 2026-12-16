// A MongoDB and a Redis of our own for the tests, on free ports and in a temporary folder. The
// tests empty them all the time, so they must never be the ones a person uses.
import { type ChildProcess, spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { connect, createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      server.close(() => resolve(typeof address === 'object' && address ? address.port : 0))
    })
  })
}

async function waitFor(port: number, name: string, process: ChildProcess): Promise<void> {
  const until = Date.now() + 30_000
  while (Date.now() < until) {
    if (process.exitCode !== null) throw new Error(`${name} stopped while starting`)
    const open = await new Promise<boolean>((resolve) => {
      const socket = connect(port, '127.0.0.1', () => {
        socket.destroy()
        resolve(true)
      })
      socket.once('error', () => resolve(false))
    })
    if (open) return
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error(`${name} did not start`)
}

export default async function services(): Promise<() => Promise<void>> {
  const folder = mkdtempSync(join(tmpdir(), 'api-tests-'))
  const running: ChildProcess[] = []
  const stop = async () => {
    await Promise.all(running.map((p) => new Promise((resolve) => {
      if (p.exitCode !== null) return resolve(null)
      p.once('exit', resolve)
      p.kill('SIGKILL')
    })))
    rmSync(folder, { recursive: true, force: true })
  }
  const start = async (name: string, args: (port: number) => string[]): Promise<number> => {
    const port = await freePort()
    const process = spawn(name, args(port), { stdio: 'ignore' })
    const failed = new Promise<never>((_resolve, reject) => {
      process.once('error', () => reject(new Error(`${name} is not installed`)))
    })
    running.push(process)
    await Promise.race([waitFor(port, name, process), failed])
    return port
  }
  try {
    const [mongo, redis] = await Promise.all([
      start('mongod', (port) => ['--port', `${port}`, '--bind_ip', '127.0.0.1', '--dbpath', folder,
        '--nounixsocket', '--quiet', '--wiredTigerCacheSizeGB', '0.25']),
      start('redis-server', (port) => ['--port', `${port}`, '--bind', '127.0.0.1', '--save', '',
        '--dir', folder]),
    ])
    process.env.MONGODB_URI = `mongodb://127.0.0.1:${mongo}`
    process.env.REDIS_URL = `redis://127.0.0.1:${redis}`
  } catch (error) {
    await stop()
    throw error
  }
  return stop
}
