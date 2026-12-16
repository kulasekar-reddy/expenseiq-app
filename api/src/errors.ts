/** Refuse a request with a plain sentence that the page shows as it is:
 * `throw new HttpError(409, 'This name is already used.')`. A `field` names the input at fault,
 * so the page can show the sentence beside it. */
export class HttpError extends Error {
  readonly status: number
  readonly field?: string

  constructor(status: number, detail: string, field?: string) {
    super(detail)
    this.status = status
    if (field) this.field = field
  }
}
