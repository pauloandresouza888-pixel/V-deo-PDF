# Jogar no iPhone sem a barra do Safari

O jogo virou um **app web instalável (PWA)**. Instalado na tela de início, ele abre
em **tela cheia**, sem barra de endereço, sem botão de voltar e sem a barra de
ferramentas do Safari — exatamente o que atrapalhava jogar deitado.

---

## 1. Instalar no iPhone (funciona hoje)

1. Abra o endereço do jogo no **Safari** (tem que ser o Safari no iPhone — o Chrome do iOS não instala).
2. Toque em **Compartilhar** (quadrado com a flecha para cima).
3. **Adicionar à Tela de Início** → **Adicionar**.
4. Abra pelo ícone novo do **Garimpo**. Agora é tela cheia, e o jogo já abre deitado
   se você estiver com o celular na horizontal.

O jogo também fica **offline** depois do primeiro acesso (service worker guarda o
build), então não precisa de internet para brincar.

### O que já está no código
| Arquivo | Para quê |
|---|---|
| `public/manifest.webmanifest` | nome, ícone, cor, `display: standalone`, `orientation: landscape` |
| `public/icons/icon-180/192/512/1024.png` | ícone da tela de início (iOS usa o de 180) |
| `public/sw.js` | cache do app para abrir rápido e sem internet |
| `index.html` | `apple-mobile-web-app-capable`, `black-translucent`, `apple-touch-icon`, `viewport-fit=cover` |
| CSS | `env(safe-area-inset-*)` em todos os cantos: o HUD não fica embaixo do notch nem da barra de gestos |
| `src/main.ts` | registra o service worker (só no build) e mostra a dica de instalação uma vez |

> Detalhe importante: o ícone instalado só funciona em endereço **https**. A preview
> do Arena funciona enquanto a sessão está de pé; para valer sempre, publique no
> GitHub Pages (item 2).

---

## 2. Endereço fixo no GitHub Pages

O repositório já tem o workflow `.github/workflows/pages.yml`, que builda o jogo e
publica no Pages a cada push na `main`.

Falta **um ajuste de duas telas** (só o dono do repositório consegue fazer):

1. GitHub → repositório → **Settings** → **Pages**.
2. Em **Source**, escolha **GitHub Actions** (hoje está em "Deploy from a branch").
3. Rode o workflow de novo em **Actions** → *Publicar jogo* → **Re-run** (ou faça um
   push na `main`).

O endereço fica **https://pauloandresouza888-pixel.github.io/V-deo-PDF/** — esse é o
link que você adiciona à tela de início.

O `vite.config.ts` usa `base: './'`, então os arquivos funcionam tanto na raiz quanto
em subpasta (é o caso do Pages).

---

## 3. App de verdade na App Store (Capacitor)

O `capacitor.config.ts` já está pronto. Isso **precisa de um Mac** com Xcode
(o iOS não compila em Linux) e de uma conta Apple Developer (US$ 99/ano) para
publicar/instalar via TestFlight.

No Mac, dentro de `game/`:

```bash
npm install
npm i -D @capacitor/cli
npm i @capacitor/core @capacitor/ios
npm run ios:add     # cria a pasta ios/ (uma vez)
npm run ios:sync    # build do Vite + copia para o projeto Xcode
npm run ios:open    # abre no Xcode
```

No Xcode: **Signing & Capabilities** → escolha seu time; **Deployment Info** →
marque só **Landscape Left/Right** (trava o jogo deitado e esconde a barra de
status); depois **Run** no iPhone conectado ou **Archive** para a App Store.

Se quiser travar a orientação pelo `Info.plist`, é isso:

```xml
<key>UISupportedInterfaceOrientations</key>
<array>
  <string>UIInterfaceOrientationLandscapeLeft</string>
  <string>UIInterfaceOrientationLandscapeRight</string>
</array>
<key>UIStatusBarHidden</key>
<true/>
<key>UIViewControllerBasedStatusBarAppearance</key>
<false/>
```

Diferenças que valem a pena no casco nativo:
- **trava de orientação real** (PWA no iOS não trava);
- **sem barra de status** (PWA mostra a hora/bateria por cima do HUD);
- funciona offline desde a instalação, sem o "primeiro acesso";
- vira ícone na App Store, com atualização automática.

---

## 4. O que ainda não dá para testar daqui

O sandbox não tem Mac nem iPhone: não consigo ver o jogo rodando no aparelho. O que
está garantido é que o build passa (`tsc` limpo + `vite build`), que o manifest, os
ícones e o service worker são servidos corretamente e que o HTML tem as metas da
Apple. Testes de "ficou bom no seu iPhone" precisam ser feitos por você.

---

## Endereço publicado (GitHub Pages)

O site do repositório já serve outro app na raiz (`index.html` = PDF Video Aula).
Para não derrubar esse app, o jogo é publicado em **subpasta**:

- **https://pauloandresouza888-pixel.github.io/V-deo-PDF/jogo/**

O Pages está no modo "Deploy from a branch" (`main` / raiz), então o que está na
pasta `jogo/` do repositório é exatamente o que vai pro ar. Para atualizar:

```bash
cd game
npm run publish:pages     # builda em ../jogo
git add ../jogo && git commit -m "jogo: novo build" && git push
```

Se um dia você mudar o Pages para **GitHub Actions** (Settings → Pages → Source),
o workflow `.github/workflows/pages.yml` monta o site com o app da raiz **e** o jogo
em `/jogo/`, do mesmo jeito. As duas rotas dão no mesmo lugar.

---

## Verificação (feita em 09/12)

Página publicada carregando **61 fps** com o laço de jogo rodando, manifest servido
com `display: standalone` e `orientation: landscape`, ícones e service worker no ar.

Dois tropeços no caminho, para registro:

1. **Raiz do Pages é de outro app.** O `index.html` do repositório é o *PDF Video Aula*.
   Publicar o jogo na raiz derrubaria esse app. Solução: build em `jogo/` (subpasta)
   e workflow que monta o site com os dois.
2. **`headlight` ficou sem ser criado** na reforma da cabine, mas `setLights()`
   continuava escrevendo `headlight.intensity` → *Uncaught TypeError* no primeiro
   frame e o jogo não rodava. Corrigido (SpotLight recriado no teto) e agora o smoke
   test roda `setLights()` nas duas máquinas.

> Se o iPhone mostrar a versão antiga depois de atualizar: feche o app da tela de
> início, abra de novo; ou no Safari recarregue com o endereço `?v=2` (o service
> worker entrega o HTML da rede primeiro).

---

## Som no iPhone (corrigido em 09/12)

O jogo ficou mudo porque **cinco coisas** se somaram:

1. **Chavinha de silencioso** — no iOS o WebAudio nasce na categoria *ambient*, que é
   cortada pelo mute. Agora `navigator.audioSession.type = 'playback'` (iOS 17.5+)
   coloca o jogo na categoria de mídia e ele toca mesmo com a chavinha ligada.
2. **Contexto suspenso** — o iOS suspende o áudio quando o app vai para segundo plano.
   Agora há buffer mudo de desbloqueio no gesto, `resume()` em
   `pointerdown/touchend/keydown`, em `visibilitychange` e retentativas em 120 e 400 ms.
3. **Botão SOM se auto-mutava** — o primeiro toque no botão disparava `start()` **e**
   `toggle()` no mesmo evento. Agora o 1º toque só liga e o rótulo (Som/Mudo) segue o
   estado real.
4. **Faixa inaudível** — o motor era 40-100 Hz com lowpass em 260 Hz: no alto-falante
   do celular isso é silêncio. Entraram um harmônico médio (3,4× a fundamental), uma
   camada de batida em ~520 Hz e o lowpass subiu para 420-1520 Hz.
5. **Cache do service worker** — subiu para `garimpo-v2` e limpa os caches antigos.

Aviso no HUD quando o contexto está suspenso: **TOQUE NA TELA PARA O SOM**.

Se ainda ficar mudo num iPhone com iOS anterior ao 17.5, não há API para furar o
silencioso: precisa desligar a chavinha lateral (o volume de mídia é o do botão
lateral, não o do toque).
