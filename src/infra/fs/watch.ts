import { watch as listen } from 'node:fs'

export function watch(root: string, done: (paths: string[]) => void, wait = 200) {
  let hold = new Set<string>()
  let timer: NodeJS.Timeout | undefined
  const w = listen(root, { recursive: true }, (_, file) => {
    if (!file || file === '.git' || file.startsWith('.git/')) return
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
