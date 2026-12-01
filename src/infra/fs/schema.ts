import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import Ajv from 'ajv/dist/2020.js'
import { Fault } from '../../core/fault.ts'

export type Check = (name: string, doc: unknown, file: string) => void

export async function schema(dir: string): Promise<Check> {
  const ajv = new Ajv.default({ allErrors: true, strict: false })
  for (const f of (await readdir(dir)).filter((f) => f.endsWith('.json'))) {
    ajv.addSchema(JSON.parse(await readFile(join(dir, f), 'utf8')), f)
  }
  return (name, doc, file) => {
    const v = ajv.getSchema(`${name}.json`)
    if (!v) throw new Fault('invalid', `schema/${name}.json is missing`)
    if (!v(doc)) throw new Fault('invalid', `${file}: ${ajv.errorsText(v.errors)}`)
  }
}
