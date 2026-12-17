export class CliConfigError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'CliConfigError'
    this.code = code
  }
}
