import type { Plugin } from 'vite'

export function preloadForPath(base: string, files: Record<string, string[]>, path: string): string[]
export function routePreload(): Plugin
