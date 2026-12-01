import { watch as listen } from 'node:fs'

export function watch(root: string, done: (paths: string[]) => void, wait = 200, skip = ['.git']) {
  let hold = new Set<string>()
  let timer: NodeJS.Timeout | undefined
  const w = listen(root, { recursive: true }, (_, file) => {
    if (!file || skip.some((s) => file === s || file.startsWith(`${s}/`))) return
    hold.add(file)
    clearTimeout(timer)
    timer = setTimeout(() => {
      const paths = [...hold]
      hold = new Set()
      done(paths)
    }, wait)
  })
  return () => {
    clearTimeout(timer)
    w.close()
  }
}
