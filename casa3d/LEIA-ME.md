# NORYL — casa 3D (versão web para teste no navegador)

Pasta pronta para GitHub Pages. Não precisa de build: é só servir esta pasta.

- `index.html` — o jogo (three.js 0.160 vem do cdn.jsdelivr.net; tudo o mais está dentro do arquivo).
- `parte0.bin`, `parte1.bin`, `parte2.bin` — o modelo 3D (GLB de 76 MB) dividido em 3 partes de até 26 MB,
  porque o envio ao GitHub derruba arquivos acima de ~30 MB. O `index.html` baixa as 3 e junta na hora.
  As 3 partes precisam ficar na MESMA pasta do `index.html`, com estes nomes.
- `.nojekyll` — para o GitHub Pages servir os arquivos como estão.

Como publicar (instruções para o outro chat):
1. Publicar esta pasta num lugar SEPARADO do jogo de interface — de preferência um repositório só para ela
   (ex.: `NORYL-casa3d`) com GitHub Pages ligado (Settings → Pages → branch main, pasta raiz).
   NÃO colocar dentro de `app/src/main/assets/www/`: isso entraria no APK (+76 MB).
2. Se precisar ficar no mesmo repositório da interface, usar uma pasta própria (ex.: `casa3d/`) e fazer o workflow do
   Pages copiar essa pasta para dentro do site publicado, sem tocar no `www` do APK. Link ficaria `.../casa3d/`.
3. Depois de abrir no navegador, recarregar a página a cada versão nova (as partes são baixadas sem cache).

Atenção: o site do GitHub Pages é público. O modelo da arandela ("Antique Victorian Wall Lamp", Galinha) é licença
Sketchfab Standard, que não permite deixar o arquivo do modelo disponível para download; para teste curto o risco é
pequeno, mas o ideal é apagar o repositório/site depois do teste.
