// Packs the Linux and Windows apps. The Android app is in android/.
const { readFileSync } = require('node:fs')
const { owner, repo } = require('./src/shared/downloads.json')

/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: 'com.pixonlabs.pixboard',
  productName: 'PixBoard',
  copyright: 'PixonLabs',
  extraMetadata: { name: 'pixboard', homepage: 'https://pixonlabs.github.io/pixboard/', main: 'dist/desktop/main.cjs', version: readFileSync('VERSION', 'utf8').trim() },
  directories: { output: 'dist/release', buildResources: 'public' },
  // Everything is bundled already, so node_modules stays out.
  files: ['dist/desktop', 'dist/device', '!node_modules'],
  electronLanguages: ['en-US'],
  npmRebuild: false,
  publish: { provider: 'github', owner, repo },
  icon: 'public/icon.png',
  linux: { target: 'deb', category: 'Office', syncDesktopName: true, artifactName: 'PixBoard-linux.${ext}' },
  deb: { maintainer: 'PixonLabs <pixonlabs@users.noreply.github.com>' },
  win: { target: 'nsis', artifactName: 'PixBoard-windows.${ext}' },
  // No .blockmap file in the release. Windows updates download the whole installer.
  nsis: { oneClick: true, perMachine: false, differentialPackage: false },
}
