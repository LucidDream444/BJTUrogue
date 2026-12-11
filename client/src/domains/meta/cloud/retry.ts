/** Coalesce triggers; failures back off, foreground events cannot create a tight loop. */
export class RetryGate<T> {
  private active: Promise<T> | null = null
  private nextAt = 0
  private failures = 0
  constructor(private readonly run: () => Promise<T>, private readonly failed: (value: T) => boolean,
    private readonly backoff: readonly number[], private readonly now = Date.now) {}
  trigger(force = false): Promise<T | null> {
    if (this.active) return this.active
    if (!force && this.now() < this.nextAt) return Promise.resolve(null)
    this.active = this.run().then((result) => {
      if (this.failed(result)) {
        this.nextAt = this.now() + this.backoff[Math.min(this.failures++, this.backoff.length - 1)]
      } else { this.failures = 0; this.nextAt = this.now() + this.backoff[0] }
      return result
    }).finally(() => { this.active = null })
    return this.active
  }
}
