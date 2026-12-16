// Request log: method, path and status only (R56).
import type { NextFunction, Request, Response } from 'express'

/** Why: notes, search text and chat text travel in bodies and query strings, so neither is ever
 * logged; only what is needed to see what happened. */
export function logRequests(request: Request, response: Response, next: NextFunction): void {
  response.on('finish', () => {
    const path = request.originalUrl.split('?')[0]
    console.log(`${request.method} ${path} ${response.statusCode}`)
  })
  next()
}
