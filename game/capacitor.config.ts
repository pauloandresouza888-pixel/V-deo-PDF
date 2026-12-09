import type { CapacitorConfig } from '@capacitor/cli'

/**
 * Casca nativa (iOS/Android) para gerar um app de verdade na App Store.
 * O jogo em si continua sendo o build do Vite em `dist/`.
 *
 * No Mac:
 *   npm i -D @capacitor/cli
 *   npm i @capacitor/core @capacitor/ios
 *   npm run ios:add      # cria a pasta ios/ (só na primeira vez)
 *   npm run ios:sync     # build do Vite + copia para o projeto Xcode
 *   npm run ios:open     # abre no Xcode
 */
const config: CapacitorConfig = {
  appId: 'com.garimpo.terraplenagem',
  appName: 'Garimpo',
  webDir: 'dist',
  backgroundColor: '#10130f',
  ios: {
    contentInset: 'never',
    backgroundColor: '#10130f',
    // tela cheia de verdade, sem barra de status desenhando por cima
    preferredContentMode: 'mobile',
    scrollEnabled: false,
  },
  android: {
    backgroundColor: '#10130f',
    allowMixedContent: false,
  },
  server: {
    // assets locais: o jogo roda offline dentro do app
    androidScheme: 'https',
  },
}

export default config
