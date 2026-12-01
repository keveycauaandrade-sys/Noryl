# NORYL — contexto para o Claude

Jogo em **HTML + CSS + JavaScript puro** (sem framework, sem build, sem npm) rodando num
**WebView Android** em tela cheia e deitado. Não é Godot nem Unity.

## Onde fica cada coisa
| Caminho | O que é |
|---|---|
| `app/src/main/assets/www/index.html` | Telas (`<section class="tela">`), vídeos e botões do menu |
| `app/src/main/assets/www/script.js` | Toda a lógica: palco, intro, título, menu, sons (~400 linhas) |
| `app/src/main/assets/www/style.css` | Palco fixo 1920×1080 escalado por `--scale`, camadas, estados |
| `app/src/main/assets/www/som/*.m4a` | Sons originais |
| `app/src/main/assets/www/sons.js` | **Gerado** (base64 dos sons, 2,4 MB). Regenerar: `python3 ferramentas/gerar-sons.py` |
| `app/src/main/assets/www/img/` | PNGs das artes do menu e vídeos `.mp4` (intro 38 MB, cena 14 MB) |
| `app/src/main/java/com/zunu/noryl/MainActivity.java` | WebView: abre `index.html?app=1`, tela cheia, `localStorage` ligado |
| `.github/workflows/build-apk.yml` | Todo push gera o APK (Releases `teste-N`) |
| `.github/workflows/site.yml` | Push na `main` publica a pasta `www` no GitHub Pages |

## Regras de ouro
- **Nunca** ler, abrir, `cat` ou `grep` sem filtro em `sons.js`, `.mp4`, `.png` ou `.m4a`: são enormes e
  não têm nada útil. Para buscar, use `--glob '!sons.js'`.
- Coordenadas em **px do palco 1920×1080** (o CSS escala). Tempos em **segundos**, medidos
  quadro a quadro nos vídeos de referência: não "arredonde" constantes como `PAUSA`, `DESLOC`, `PRETO`.
- Reaproveite os ajudantes que já existem em `script.js`: `$`, `at(seg, fn)`, `anima(el, keys)`,
  `desloca`, `pausaEm`, `mostraTela`, `cortina`, `SOM.tocar/pararGrupo/comecarTrilha`, `seleciona`.
- Trava `ocupado` durante trocas de tela; `{ once: true }` nos listeners de vídeo; todo
  `video.play()` tem `.catch` (fallback mudo).
- Nomes e comentários em português, no estilo dos que já existem.
- Telas novas: `<section class="tela escondida" id="tela-x">` + `mostraTela('tela-x')`.
  As opções do menu hoje abrem `tela-provisoria` (função `confirma` → `tocaSaida`).
- Salvamento: `localStorage` (já liberado no WebView).

## Como testar
- Sintaxe: `node --check app/src/main/assets/www/script.js`
- No navegador: `python3 -m http.server -d app/src/main/assets/www 8000` e abrir `localhost:8000`
  (sem `?app=1` ele pede tela cheia). Chromium + Playwright já vêm instalados na nuvem para prints.
- No celular: fazer push e baixar o APK em Releases (`teste-N`).
