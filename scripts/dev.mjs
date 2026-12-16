// `npm run dev`: the API and the website together. Ctrl+C stops both.
import { spawn } from 'node:child_process'

const parts = [
  ['node', ['--watch', '--env-file-if-exists=.env', 'api/src/main.ts', '--port', '8000']],
  ['npm', ['--prefix', 'web', 'run', 'dev']],
].map(([command, args]) => spawn(command, args, { stdio: 'inherit' }))

const stop = () => parts.forEach((part) => part.kill())
parts.forEach((part) => part.on('exit', stop))
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
