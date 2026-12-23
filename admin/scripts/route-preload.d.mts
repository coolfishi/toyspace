import type { Plugin } from 'vite'

export function preloadForPath(files: Record<string, string[]>, path: string, signedIn: boolean): string[]
export function routePreload(): Plugin
