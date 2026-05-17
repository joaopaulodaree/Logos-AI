# Logos · Brand Assets

Pacote completo de identidade visual.

## Estrutura

```
assets/brand/
├── logo-mark-bolt.svg          ← marca principal (raio com gradiente)
├── logo-mark-bolt-flat.svg     ← variante chapada
├── logo-mark-lambda.svg        ← λ grego (alternativa editorial)
├── logo-mark-rings.svg         ← anéis concêntricos (filosófico)
├── logo-wordmark.svg           ← "Logos" em Instrument Serif
├── logo-lockup.svg             ← marca + wordmark
├── favicon.svg                 ← simplificado pra <24px
├── app-icon-512.svg            ← ícone app gradiente
├── app-icon-512-dark.svg       ← ícone app dark
├── app-icon-512-rings.svg      ← ícone app anéis
└── png/
    ├── favicon-16.png          ← favicon raster
    ├── favicon-32.png
    ├── favicon-48.png
    ├── favicon-64.png
    ├── apple-touch-icon.png    ← 180×180 pra iOS
    ├── icon-192.png            ← PWA manifest
    ├── icon-512.png
    ├── icon-512-dark.png
    ├── icon-1024.png
    ├── logo-mark-64.png        ← logo PNG em vários tamanhos
    ├── logo-mark-128.png
    ├── logo-mark-256.png
    ├── logo-mark-512.png
    └── og-image.png            ← 1200×630 social card
```

## Como usar no `index.html`

Cole no `<head>`:

```html
<!-- favicon -->
<link rel="icon" type="image/svg+xml" href="/assets/brand/favicon.svg">
<link rel="icon" type="image/png" sizes="32x32" href="/assets/brand/png/favicon-32.png">
<link rel="icon" type="image/png" sizes="16x16" href="/assets/brand/png/favicon-16.png">

<!-- Apple touch icon -->
<link rel="apple-touch-icon" sizes="180x180" href="/assets/brand/png/apple-touch-icon.png">

<!-- PWA -->
<link rel="manifest" href="/manifest.webmanifest">
<meta name="theme-color" content="#1ee198">

<!-- Open Graph / social -->
<meta property="og:title" content="Logos — Pense em voz alta.">
<meta property="og:description" content="O copiloto de IA brasileiro pra estudar, escrever e pensar.">
<meta property="og:image" content="/assets/brand/png/og-image.png">
<meta property="og:type" content="website">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="/assets/brand/png/og-image.png">
```

## Tokens da marca

- **Verde primário**: `oklch(0.79 0.19 159)` ≈ `#1ee198`
- **Verde profundo**: `oklch(0.62 0.16 159)` ≈ `#0ca36a`
- **Background**: `#08090a`
- **Texto primário**: `#f3f4f3`

## Tipografia

- **Display**: Instrument Serif (Google Fonts)
- **UI**: Outfit (Google Fonts)
- **Mono**: JetBrains Mono (Google Fonts)
