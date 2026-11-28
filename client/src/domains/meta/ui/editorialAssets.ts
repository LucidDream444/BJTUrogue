import type Phaser from 'phaser'
import { EDITORIAL_DETAIL_ASSETS, EDITORIAL_BUTTON_NAMES, imageUrl } from '@/core/assetManifest'
export const EDITORIAL_BUTTONS = EDITORIAL_BUTTON_NAMES
export function preloadEditorial(scene: Phaser.Scene): void {
  for (const asset of EDITORIAL_DETAIL_ASSETS) {
    if (!scene.textures.exists(asset.key)) scene.load.image(asset.key, imageUrl(asset))
  }
  scene.load.json('achievements.json', imageUrl({ key: 'achievements', path: 'config/achievements.json', kind: 'image', placeholder: false }))
}

