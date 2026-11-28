import type Phaser from 'phaser'
import { EDITORIAL_DETAIL_ASSETS, EDITORIAL_BUTTON_NAMES, EDITORIAL_ART, findAsset, imageUrl } from '@/core/assetManifest'
export const EDITORIAL_BUTTONS = EDITORIAL_BUTTON_NAMES
export function preloadEditorial(scene: Phaser.Scene): void {
  for (const asset of EDITORIAL_DETAIL_ASSETS) {
    if (!scene.textures.exists(asset.key)) scene.load.image(asset.key, imageUrl(asset))
  }
  const quitArt = findAsset(EDITORIAL_ART.growth)
  if (quitArt && !scene.textures.exists(quitArt.key)) {
    scene.load.image(quitArt.key, imageUrl(quitArt))
  }
  if (!scene.cache.json.exists('achievements.json')) {
    scene.load.json('achievements.json', 'config/achievements.json')
  }
}

