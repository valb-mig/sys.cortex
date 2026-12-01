export type Blob = { text: string } | { file: string }

export type Tree = Map<string, Blob>
