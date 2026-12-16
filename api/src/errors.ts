/** Refuse a request with a plain sentence that the page shows as it is:
 * `throw new HttpError(409, 'This name is already used.')`. */
export class HttpError extends Error {
  readonly status: number

  constructor(status: number, detail: string) {
    super(detail)
    this.status = status
  }
}
