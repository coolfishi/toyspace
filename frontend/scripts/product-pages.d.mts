import type { Plugin } from 'vite'
import type { Product } from '../src/types'

export function loadProducts(): Promise<Product[]>
export function productHtml(html: string, product: Pick<Product, 'id' | 'name' | 'tagline'>): string
export function productPages(): Plugin
