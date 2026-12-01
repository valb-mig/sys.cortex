export type Code = 'not_found' | 'invalid'

export class Fault extends Error {
  code: Code

  constructor(code: Code, message: string = code) {
    super(message)
    this.code = code
  }
}
