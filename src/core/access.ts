export type Visibility = 'public' | 'private'

export type Client = { name: string; private: boolean }

export const visible = (c: Client, v: Visibility) => v === 'public' || c.private
