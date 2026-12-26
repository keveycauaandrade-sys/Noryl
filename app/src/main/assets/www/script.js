// ===================================================================
// NORYL — tela inicial, vídeo de apresentação, tela do título e menu
// Todos os tempos (em segundos) foram medidos quadro a quadro no vídeo de referência.
// ===================================================================

const $ = (id) => document.getElementById(id);
const at = (s, fn) => setTimeout(fn, s * 1000);

// ---------- ESCALA DO PALCO ----------
// Mantém o palco 1920x1080 inteiro na tela, sem distorcer.
function fitStage() {
  const scale = Math.min(innerWidth / 1920, innerHeight / 1080);
  $('stage').style.setProperty('--scale', scale);
}
addEventListener('resize', fitStage);
fitStage();

// ---------- AJUDANTES DE ANIMAÇÃO ----------
// Opacidade por pontos: keys = [[segundo, opacidade], ...], contados a partir de "agora".
function anima(el, keys) {
  const start = keys[0][0], end = keys[keys.length - 1][0], dur = end - start;
  const frames = keys.map(([t, o]) => ({ offset: dur ? (t - start) / dur : 1, opacity: o }));
  el.animate(frames, { delay: start * 1000, duration: Math.max(dur, 0.001) * 1000, fill: 'both' });
}

// Desloca os tempos de uma lista de pontos (para a parte que começa no toque).
const desloca = (keys, d) => keys.map(([t, v]) => [t - d, v]);


// ===================================================================
// SONS (Web Audio: tempo exato e trilha em loop sem emenda)
// Posições medidas nos seus vídeos de referência.
// ===================================================================
const TRILHA_FIM = 76.74;   // segundo em que a música da trilha termina (depois disso é só o vazio)

// ---------- CONFIGURAÇÕES SALVAS (localStorage) ----------
const CONFIG_PADRAO = { v: 1, musica: 10, efeitos: 10, pularIntro: false };
const CONFIG_CHAVE = 'noryl.config';
const nivelValido = (n, padrao) => {
  n = Math.round(Number(n));
  return Number.isFinite(n) ? Math.min(10, Math.max(0, n)) : padrao;
};
function carregaConfig() {
  const c = { ...CONFIG_PADRAO };
  try {
    const salvo = JSON.parse(localStorage.getItem(CONFIG_CHAVE));
    if (salvo && typeof salvo === 'object') {
      c.musica = nivelValido(salvo.musica, c.musica);
      c.efeitos = nivelValido(salvo.efeitos, c.efeitos);
      c.pularIntro = salvo.pularIntro === true;
    }
  } catch (e) {}
  return c;
}
function salvaConfig() {
  try { localStorage.setItem(CONFIG_CHAVE, JSON.stringify(CONFIG)); } catch (e) {}
}
const CONFIG = carregaConfig();
const ganhoDoNivel = (n) => (n / 10) * (n / 10);   // curva quadrática: 0..10 -> 0..1

const SOM = {
  ctx: null, ganhos: {}, buffers: {}, trilha: null, agendados: [],
  iniciar() {                       // chamado no primeiro toque (libera o som)
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    // um canal de volume para a música e outro para os efeitos
    ['musica', 'efeitos'].forEach((canal) => {
      const g = this.ctx.createGain();
      g.gain.value = ganhoDoNivel(CONFIG[canal]);
      g.connect(this.ctx.destination);
      this.ganhos[canal] = g;
    });
    this.ctx.resume && this.ctx.resume();
    // a decodificação só começa em carregarJa() (perto do fim da intro), para não travar o vídeo
    // prontos = rádio e trilha decodificados (o que o título precisa); o resto vem depois
    this.prontos = new Promise((ok) => { this.resolveProntos = ok; });
    if (CONFIG.pularIntro) this.carregarJa();   // pulando a intro o título vem logo em seguida
  },
  // dispara a decodificação uma única vez
  carregarJa() {
    if (!this.ctx || this.carregando) return;
    this.carregando = true;
    this.carregar().then(this.resolveProntos);   // garantia, se rádio ou trilha falharem
  },
  // decodifica um som por vez (rádio e trilha primeiro), com pausa de 30ms entre eles;
  // termina quando todos acabaram (mesmo se algum falhar)
  async carregar() {
    const ordem = ['radio', 'trilha'].concat(Object.keys(SONS_DADOS).filter((n) => n !== 'radio' && n !== 'trilha'));
    for (const nome of ordem) {
      if (!SONS_DADOS[nome]) continue;
      try {
        const b = await fetch(SONS_DADOS[nome]).then((r) => r.arrayBuffer());
        this.buffers[nome] = await new Promise((ok, erro) => this.ctx.decodeAudioData(b, ok, erro));
      } catch (e) {}
      if (nome === 'trilha') {
        this.resolveProntos && this.resolveProntos();
        // se o título já pediu a trilha antes dela ficar pronta, ela entra agora
        if (this.trilhaPendente) { this.trilhaPendente = false; this.comecarTrilha(0); }
      }
      await new Promise((ok) => setTimeout(ok, 30));
    }
  },
  // muda o volume de um canal ('musica' ou 'efeitos'), nível 0 a 10; funciona mesmo sem o som iniciado
  volume(canal, nivel) {
    CONFIG[canal] = nivelValido(nivel, CONFIG[canal]);
    const g = this.ganhos[canal];
    if (this.ctx && g) g.gain.setTargetAtTime(ganhoDoNivel(CONFIG[canal]), this.ctx.currentTime, 0.03);
  },
  // toca um som daqui a "atraso" segundos, começando "offset" segundos dentro do arquivo
  tocar(nome, atraso = 0, offset = 0, opcoes = {}) {
    const buf = this.buffers[nome];
    if (!this.ctx || !buf) return null;
    // som suspenso: tenta liberar e não agenda (senão tudo toca junto e atrasado depois)
    if (this.ctx.state !== 'running') {
      this.ctx.resume().catch?.(() => {});
      if (!opcoes.loop) return null;
    }
    const fonte = this.ctx.createBufferSource();
    fonte.buffer = buf;
    if (opcoes.loop) fonte.loop = true;
    const ganho = this.ctx.createGain();
    ganho.gain.value = opcoes.volume ?? 1;
    fonte.connect(ganho).connect(this.ganhos[opcoes.canal === 'musica' ? 'musica' : 'efeitos'] || this.ctx.destination);
    const quando = this.ctx.currentTime + Math.max(0, atraso);
    fonte.start(quando, Math.max(0, offset - Math.min(0, atraso)));
    if (opcoes.grupo) this.agendados.push(fonte);
    return fonte;
  },
  pararGrupo() {                    // cancela os sons já agendados do loop
    this.agendados.forEach((f) => { try { f.stop(); } catch (e) {} });
    this.agendados = [];
  },
  comecarTrilha(atraso) {
    if (this.trilha) return;
    const fonte = this.tocar('trilha', atraso, 0, { loop: true, canal: 'musica' });
    if (!fonte) { this.trilhaPendente = !!this.ctx; return; }   // ainda decodificando: entra quando chegar
    // A trilha repete a partir do ponto em que a música termina (76,74s),
    // pulando o vazio do final. O início é contado do primeiro som real do arquivo.
    const dados = fonte.buffer.getChannelData(0);
    let inicio = 0;
    while (inicio < dados.length && Math.abs(dados[inicio]) < 0.0005) inicio++;
    const ini = inicio / fonte.buffer.sampleRate;
    fonte.loopStart = ini;
    fonte.loopEnd = Math.min(fonte.buffer.duration, ini + TRILHA_FIM);
    this.trilha = fonte;
  }
};

// ---------- SOM SEMPRE LIBERADO ----------
// O iPhone só libera o som em "click"/"touchend" (não em "pointerdown"). A cada toque desses,
// se o som estiver suspenso, ele volta. Assim os efeitos nunca ficam presos esperando.
['touchend', 'click', 'keydown'].forEach((ev) => document.addEventListener(ev, () => {
  if (SOM.ctx && SOM.ctx.state !== 'running') SOM.ctx.resume().catch?.(() => {});
}, true));

// ---------- TROCA DE TELAS ----------
function mostraTela(id) {
  document.querySelectorAll('.tela').forEach((t) => t.classList.toggle('escondida', t.id !== id));
}
function cortina(fechar) {
  $('cortina').classList.toggle('fechada', fechar);
}

// ===================================================================
// TELA 0 — TOQUE PARA INICIAR
// O primeiro toque libera o som do vídeo (regra dos navegadores de celular).
// ===================================================================
// ===================================================================
// TELA 0 — TOQUE PARA INICIAR (vídeo do fundo + frase)
// O fundo roda até 4,4s (luz formada) e congela; a frase acende entre 1,4s e 2,6s,
// como no vídeo de referência, e depois pulsa. No toque, o fundo roda o final (8,52s → 9,05s,
// tudo some no preto), a frase apaga junto e a intro começa.
// (a saída é feita apagando a tela, com a curva medida no fim do vídeo)
// ===================================================================
const INICIO_CONGELA = 4.4;     // a luz já está formada; o vídeo fica parado daqui
const FRASE_LIBERA = 2.6;       // a frase terminou de acender: o toque já vale
// opacidade de cada parte da frase a cada quadro (1/25s), a partir de 1,44s (medido na referência)
const FRASE_ENTRA = [
  [0,0,0,0,0,0,.1,.1,.1,.2,.2,.2,.3,.3,.4,.5,.5,.5,.6,.6,.7,.7,.8,.8,.9,.9,.9,1,1,1],
  [0,0,0,0,0,0,.1,.2,.2,.3,.3,.3,.5,.6,.6,.7,.7,.7,.7,.7,.8,.9,.9,.9,.9,.9,.9,1,1,1],
  [0,0,.1,.1,.1,.2,.2,.2,.2,.3,.3,.3,.4,.4,.4,.4,.5,.5,.5,.6,.7,.7,.8,.8,.9,1,1,1,1,1],
  [0,0,0,0,0,0,0,0,0,.1,.1,.2,.3,.3,.4,.5,.5,.5,.6,.6,.7,.7,.8,.9,.9,1,1,1,1,1]
];
// apagando na saída (a partir de 8,52s), medido na referência
const FRASE_SAI = [1, 1, .97, .94, .87, .75, .62, .51, .42, .28, .2, .11, .05, .01, 0];
let tocouInicio = false, podeTocarInicio = false;

(function iniciaTelaToque() {
  const v = $('inicio-video');
  v.currentTime = 0;
  v.play().catch(() => {});
  pausaEm(v, INICIO_CONGELA, () => {});
  document.querySelectorAll('.toque-parte').forEach((img, i) => {
    const n = FRASE_ENTRA[i].length;
    img.animate(FRASE_ENTRA[i].map((o, k) => ({ offset: k / (n - 1), opacity: o })),
      { delay: 1440, duration: (n - 1) * 40, fill: 'both' });
  });
  at(FRASE_LIBERA, () => {
    $('toque-frase').classList.add('pulsando');
    podeTocarInicio = true;
    if (tocouInicio) saidaDoInicio();
  });
})();

// Toque: libera o som e a intro no próprio toque (regra dos celulares) e roda a saída.
$('tela-inicio').addEventListener('pointerdown', () => {
  if (tocouInicio) return;
  tocouInicio = true;
  // No navegador pede tela cheia; no app Android ele já abre em tela cheia (?app=1)
  const noApp = location.search.includes('app=1');
  const pedirTelaCheia = document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen;
  if (!noApp) {
    try { pedirTelaCheia && pedirTelaCheia.call(document.documentElement).catch?.(() => {}); } catch (e) {}
  }
  SOM.iniciar();
  if (!CONFIG.pularIntro) {             // "destrava" a intro com som dentro do toque, sem tocar nada
    const intro = $('intro-video');
    const p = intro.play();
    intro.pause();
    if (p && p.catch) p.catch(() => {});
  }
  if (podeTocarInicio) saidaDoInicio();   // antes da frase formar, a saída espera ela terminar
});

// No iPhone o "click" do mesmo toque é que libera de verdade o som e a intro com áudio
$('tela-inicio').addEventListener('click', () => {
  SOM.iniciar();
  if (SOM.ctx && SOM.ctx.state !== 'running') SOM.ctx.resume().catch?.(() => {});
  const intro = $('intro-video');
  if (!CONFIG.pularIntro && intro.paused && $('tela-intro').classList.contains('escondida')) {
    const p = intro.play();
    intro.pause();
    if (p && p.catch) p.catch(() => {});
  }
});

// Saída: a tela inteira (fundo + frase) apaga até o preto com a mesma curva do final do vídeo
// (0,52s). É feita direto na tela, sem depender de carregar o fim do vídeo, então é sempre na hora.
// Com a tela preta, a intro começa.
function saidaDoInicio() {
  const tela = $('tela-inicio');
  const frase = $('toque-frase');
  frase.style.opacity = getComputedStyle(frase).opacity;
  frase.classList.remove('pulsando');
  tela.animate(FRASE_SAI.map((o, k) => ({ offset: k / (FRASE_SAI.length - 1), opacity: o })),
    { duration: (FRASE_SAI.length - 1) * 40, fill: 'forwards' });
  at((FRASE_SAI.length - 1) * 0.04 + 0.05, () => {
    $('inicio-video').pause();
    tela.classList.add('escondida');
    comecaJogo();
  });
}

function comecaJogo() {
  if (CONFIG.pularIntro) {
    SOM.iniciar();                       // libera o som no mesmo toque (e já decodifica)
    carregaCena();
    const v = $('intro-video');          // a intro não vai ser usada: libera a memória já
    v.removeAttribute('src');
    v.load();
    $('tela-inicio').classList.add('escondida');   // tela preta enquanto os sons decodificam
    fimDaIntro(true);                    // ele espera o rádio e a trilha (no máximo 4s)
    return;
  }
  iniciaIntro();          // a intro começa logo depois da saída da tela de toque
}


// ===================================================================
// TELA 1 — VÍDEO DE APRESENTAÇÃO (com botão discreto de pular)
// ===================================================================
let introAcabou = false;
let cenaCarregando = false;
function carregaCena() {              // só uma vez: recarregar reiniciaria o download
  if (cenaCarregando) return;
  cenaCarregando = true;
  preCarrega('cena');
}
// com preload="none" no HTML, o load() sozinho não baixa nada: liga o preload antes
function preCarrega(id) {
  const v = $(id);
  v.preload = 'auto';
  v.load();
}

function iniciaIntro() {
  const video = $('intro-video');
  video.controls = false;
  mostraTela('tela-intro');
  video.currentTime = 0;
  video.play().catch(() => { video.muted = true; video.play(); }); // se o som for bloqueado, roda mudo
  // durante a intro: sons (depois dos 17s, o título já passou) e a cena do título (depois dos 20s)
  video.addEventListener('timeupdate', () => {
    if (introAcabou || !video.duration) return;
    if (video.currentTime >= 20) carregaCena();   // a cena (14 MB) começa a baixar bem antes do fim da intro
    if (video.currentTime >= 17) SOM.carregarJa();
  });
  at(3, () => $('pular').classList.add('visivel'));
  video.addEventListener('ended', () => fimDaIntro(false), { once: true });
  // Se o aparelho abrir o vídeo no player dele e o jogador fechar, segue para o título
  video.addEventListener('webkitendfullscreen', () => fimDaIntro(true), { once: true });
}

$('pular').addEventListener('click', (e) => {
  e.stopPropagation();
  $('pular').classList.remove('visivel');
  carregaCena();                       // adianta a cena e os sons enquanto a cortina fecha
  SOM.carregarJa();
  cortina(true);                       // escurece em 0,8s
  at(0.85, () => fimDaIntro(true));
});

function fimDaIntro(pulou) {
  if (introAcabou) return;
  introAcabou = true;
  const video = $('intro-video');
  video.pause();
  video.removeAttribute('src');        // libera memória do celular
  video.load();
  if (document.webkitFullscreenElement === video && document.webkitExitFullscreen) document.webkitExitFullscreen();
  carregaCena();
  SOM.carregarJa();
  mostraTela('tela-menu');
  // o título só começa com o rádio e a trilha prontos (no máximo 4s de espera); a tela fica preta
  const espera = new Promise((ok) => setTimeout(ok, 4000));
  Promise.race([SOM.prontos || Promise.resolve(), espera]).then(iniciaTelaTitulo);
  if (pulou) at(0.05, () => cortina(false));
}

// ===================================================================
// TELA 2 — CENA EM VÍDEO
// O vídeo começa com a tela preta depois da intro, mostra o rosto, os quadros
// e o título surgindo e PAUSA aos 7,2s (logo antes do primeiro efeito), esperando o toque.
// No toque ele continua: efeitos, quadros saem, rosto se aproxima, título sobe, sangue, luz.
// Quando termina, entra o fundo do menu em loop. Os botões são os elementos reais, por cima.
// ===================================================================
const PRETO = 0.49;         // tela preta extra antes do vídeo da interface (o vídeo já começa com mais 3,4s de preto)
const PAUSA = 7.2;          // segundo do vídeo em que ele espera o toque (logo antes da 1ª falha)
const DESLOC = 3.067;       // o vídeo da interface está 3,067s à frente do vídeo de referência (tela preta)
let podeTocarTitulo = false;
let tocouNoTitulo = false;
const TOQUE_LIBERA = 3.4;   // segundo do vídeo em que a interface começa a surgir (toque já vale)
const VOLUME_TRANSICAO = 1.6;   // som do título subindo, mais alto que os outros efeitos (1 = original)

function iniciaTelaTitulo() {
  const cena = $('cena');
  cena.currentTime = 0;
  ['loop-a', 'loop-b', 'saida', 'cfg-fundo'].forEach(preCarrega);   // deixa o loop, a saída e o fundo da Settings carregando
  at(PRETO, () => {
    // rádio na tela preta e a trilha aos 3,2s (logo antes da interface surgir), em loop
    cena.addEventListener('playing', () => {
      SOM.tocar('radio', 0.07);
      SOM.comecarTrilha(3.2);
    }, { once: true });
    cena.play().catch(() => { cena.muted = true; cena.play(); });
    // o toque já vale assim que a interface começa a surgir (3,4s do vídeo);
    // se o jogador tocar antes da pausa, a transição segue direto, sem parar
    esperaTempo(cena, TOQUE_LIBERA, () => { podeTocarTitulo = true; });
    pausaEm(cena, PAUSA, () => {
      if (tocouNoTitulo) transicaoParaMenu();
    });
  });
}

// Chama "depois" quando o vídeo passa de um segundo (sem pausar)
function esperaTempo(video, segundo, depois) {
  const confere = () => {
    if (video.currentTime >= segundo) { depois(); return; }
    if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(confere);
    else requestAnimationFrame(confere);
  };
  confere();
}

// Pausa o vídeo exatamente num segundo (confere a cada quadro desenhado)
function pausaEm(video, segundo, depois) {
  const confere = () => {
    if (video.currentTime >= segundo - 0.02) {
      video.pause();
      depois();
      return;
    }
    if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(confere);
    else requestAnimationFrame(confere);
  };
  confere();
}

// Um toque em qualquer lugar da tela do título leva ao menu.
// (pointerdown: responde no primeiro toque, sem esperar o "clique" do navegador)
$('tela-menu').addEventListener('pointerdown', () => {
  if (!podeTocarTitulo || tocouNoTitulo) return;
  tocouNoTitulo = true;
  podeTocarTitulo = false;
  if ($('cena').paused) transicaoParaMenu();   // já parado na pausa: segue agora
  // senão, o vídeo ainda está chegando na pausa e segue direto quando chegar
});

// ===================================================================
// TRANSIÇÃO PARA O MENU (no toque o vídeo continua; os botões entram por cima)
// Os tempos dos botões são os do vídeo, contados a partir de onde ele está.
// ===================================================================
function transicaoParaMenu() {
  const cena = $('cena');
  cena.addEventListener('playing', () => {
    const agora = cena.currentTime;
    SOM.tocar('transicao', 7.25 - agora, 0, { volume: VOLUME_TRANSICAO });   // título subindo (aos 7,25s do vídeo)

    // Menu: cada linha pisca como neon falhando até firmar (quadros de 1/25s)
    const Q = 1 / 25;
    const pisca = (t0, seq) => desloca(seq.map((o, i) => [t0 + DESLOC + i * Q, o]), agora);
    anima($('linha-exit'),     pisca(6.08, [0, .7, 1, 0, 1, 0, .7, 1, 0, 0, 0, 0, 1]));
    anima($('linha-continue'), pisca(6.12, [0, 1, 1, 0, 1, 0, 1, 1, 0, 0, 0, 0, 1]));
    anima($('linha-newgame'),  pisca(6.28, [0, .3, 1, 0, .8, 1, 1, .6, 0, .6, 1, .6, .6, 1]));
    anima($('linha-settings'), pisca(6.44, [0, .3, 1, 0, 1, 0, .4, 1, 0, 0, 0, .8, 1]));

    // Quando o menu firma, libera os toques nas opções
    at(7.0 + DESLOC - agora, () => $('tela-menu').classList.add('menu-ativo'));
  }, { once: true });
  cena.addEventListener('ended', iniciaLoopDoMenu, { once: true });
  cena.play().catch(() => { cena.muted = true; cena.play(); });
}

let loopAtivo = false;

// Sons das falhas do loop: falha 01 no clarão do começo e falha 02 no clarão dos 7,73s.
// São agendados a cada volta do loop.
function somDoLoop() {
  SOM.pararGrupo();
  SOM.tocar('falha01', 0, 0.108, { grupo: true });
  SOM.tocar('falha02', 7.734, 0, { grupo: true });
}

// Fundo do menu em loop: dois vídeos se revezam. Um pouco antes de um acabar,
// o outro começa do zero e só aparece quando o primeiro quadro dele já está na tela.
function iniciaLoopDoMenu() {
  const a = $('loop-a'), b = $('loop-b');
  let atual = a, proximo = b;

  const mostra = (video, depois) => {
    const quandoDesenhar = () => {
      video.classList.add('visivel');
      depois && depois();
    };
    if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(quandoDesenhar);
    else video.addEventListener('playing', quandoDesenhar, { once: true });
  };

  loopAtivo = true;
  const vigia = () => {
    if (!loopAtivo) return;
    if (atual.duration && atual.currentTime >= atual.duration - 0.12) {
      const sai = atual;
      proximo.currentTime = 0;
      proximo.play().catch(() => { proximo.muted = true; proximo.play(); });
      mostra(proximo, () => { sai.classList.remove('visivel'); sai.pause(); somDoLoop(); });
      [atual, proximo] = [proximo, atual];
    }
    requestAnimationFrame(vigia);
  };

  a.currentTime = 0;
  a.play().catch(() => { a.muted = true; a.play(); });
  mostra(a, () => { $('cena').style.visibility = 'hidden'; somDoLoop(); });
  requestAnimationFrame(vigia);
}

// ===================================================================
// MENU — 1º toque seleciona (pincelada + negrito), 2º toque confirma
// ===================================================================
const PINCEL_FECHADO = 'inset(0 1779px 0 0)';
const PINCEL_ENTRA = [   // entrada medida no vídeo: 0,2s, rápida no começo
  { offset: 0,   clipPath: 'inset(0 1779px 0 0)', opacity: 0.6 },
  { offset: 0.1, clipPath: 'inset(0 1655px 0 0)', opacity: 0.75 },
  { offset: 0.3, clipPath: 'inset(0 1439px 0 0)', opacity: 1 },
  { offset: 0.5, clipPath: 'inset(0 1333px 0 0)', opacity: 1 },
  { offset: 0.7, clipPath: 'inset(0 1240px 0 0)', opacity: 1 },
  { offset: 1,   clipPath: 'inset(0 1160px 0 0)', opacity: 1 }
];
let ativa = null;      // linha selecionada

// Som de seleção: sorteia um dos 3 sons de botão, sem repetir o mesmo duas vezes seguidas.
// Começa direto no som (pula o silêncio do início de cada arquivo).
const SONS_BOTAO = [['botao1', 0.121], ['botao2', 0.162], ['botao3', 0.1]];
let ultimoSomBotao = -1;
function somDeBotao() {
  let i;
  do { i = Math.floor(Math.random() * SONS_BOTAO.length); } while (i === ultimoSomBotao);
  ultimoSomBotao = i;
  SOM.tocar(SONS_BOTAO[i][0], 0, SONS_BOTAO[i][1]);
}
let ocupado = false;   // trava durante a troca de tela

function seleciona(item) {
  const nova = item ? $('linha-' + item) : null;
  if (nova === ativa) return;
  if (ativa) {         // saída rápida: 0,08s
    const img = ativa.querySelector('.pincel img');
    const atual = getComputedStyle(img).clipPath;
    img.getAnimations().forEach((a) => a.cancel());
    img.animate([{ clipPath: atual }, { clipPath: PINCEL_FECHADO }], { duration: 80, easing: 'ease-in', fill: 'forwards' });
    ativa.classList.remove('ativa');
  }
  if (nova) {
    const img = nova.querySelector('.pincel img');
    img.getAnimations().forEach((a) => a.cancel());
    img.animate(PINCEL_ENTRA, { duration: 200, fill: 'forwards' });
    nova.classList.add('ativa');
  }
  ativa = nova;
}

document.querySelectorAll('.toque-opcao').forEach((botao) => {
  botao.addEventListener('click', (e) => {
    e.stopPropagation();
    if (ocupado) return;
    const item = botao.dataset.item;
    if (ativa && ativa.id === 'linha-' + item) confirma(item);  // 2º toque
    else { somDeBotao(); seleciona(item); }                     // 1º toque
  });
});

// Toque fora das opções tira a seleção
$('tela-menu').addEventListener('click', () => {
  if ($('tela-menu').classList.contains('menu-ativo') && !ocupado) seleciona(null);
});

// ===================================================================
// CONFIRMAÇÃO — por enquanto cada opção abre uma tela provisória
// (aqui vamos ligar as telas de verdade quando você mandar)
// ===================================================================
const NOMES = { newgame: 'NEW GAME', continue: 'CONTINUE', settings: 'SETTINGS', exit: 'EXIT' };

// Ao confirmar: toca a animação de saída do vídeo (título se desfazendo, rosto
// escurecendo até o preto) e os botões apagam piscando junto. Depois vai para a outra tela.
function confirma(item) {
  ocupado = true;
  SOM.tocar('saida');          // o som de saída começa um pouco antes da imagem, como no vídeo
  at(0.3, () => tocaSaida(item));
}

function tocaSaida(item) {
  const saida = $('saida');
  saida.currentTime = 0;
  saida.play().catch(() => { saida.muted = true; saida.play(); });
  const quandoDesenhar = () => {
    saida.classList.add('visivel');
    loopAtivo = false;
    SOM.pararGrupo();
    ['loop-a', 'loop-b'].forEach((id) => { $(id).pause(); $(id).classList.remove('visivel'); });
  };
  if (saida.requestVideoFrameCallback) saida.requestVideoFrameCallback(quandoDesenhar);
  else saida.addEventListener('playing', quandoDesenhar, { once: true });

  // botões apagam com falha, junto com as letras do título
  document.querySelectorAll('.linha').forEach((l) =>
    l.animate([{ opacity: 1 }, { opacity: 0.2 }, { opacity: 0.8 }, { opacity: 0 }],
      { delay: 60, duration: 380, fill: 'forwards', id: 'apaga' }));

  saida.addEventListener('ended', () => {
    $('provisoria-texto').textContent = NOMES[item] + ' — EM BREVE';
    if (item === 'settings') { abreSettings(); return; }
    mostraTela('tela-provisoria');
    at(0.4, () => { ocupado = false; });
  }, { once: true });
}

// Volta ao menu (por enquanto, das telas provisórias): o fundo em loop e os botões
// reaparecem saindo do preto.
function voltaAoMenu() {
  seleciona(null);
  const saida = $('saida');
  saida.pause();
  saida.classList.remove('visivel');
  document.querySelectorAll('.linha').forEach((l) => {
    l.getAnimations().forEach((a) => { if (a.id === 'apaga') a.cancel(); });
    l.style.opacity = 1;
  });
  mostraTela('tela-menu');
  iniciaLoopDoMenu();
}

// Sai de uma tela de opção de volta ao menu (cortina fecha, menu volta, cortina abre)
function saiParaMenu() {
  if (ocupado) return;
  ocupado = true;
  cortina(true);
  at(0.85, () => {
    selecionaCfg(null);
    voltaAoMenu();
    cortina(false);
    at(0.8, () => { ocupado = false; });
  });
}
$('tela-provisoria').addEventListener('click', saiParaMenu);

// ===================================================================
// TELA SETTINGS — MÚSICA, EFEITOS (barras de 0 a 10), INTRO (VER/PULAR) e VOLTAR
// Fundo em vídeo (fumaça): toca a entrada e congela; ao voltar, some junto com tudo.
// As palavras acendem letra por letra como neon falhando (tempos medidos quadro a
// quadro no vídeo de referência, 25 qps). Tocar na palavra deixa ela em negrito e
// acende a faixa de luz até o controle; o VOLTAR ganha a pincelada do menu.
// ===================================================================
// Dados medidos quadro a quadro (25 qps) no vídeo de referência da Settings.
// caixa = [x0, y0, x1, y1] da palavra no palco; letras = recorte de cada letra (clip-path);
// entra / sai = opacidade de cada letra a cada quadro (1/25 s), na entrada e na saída.
const CFG_PALAVRAS = {
  settings: {
    caixa: [122, 146, 699, 386],
    letras: ['-38px 0px 116px 0px 111px 240px -43px 240px', '116px 0px 178px 0px 173px 240px 111px 240px', '178px 0px 241px 0px 236px 240px 173px 240px', '241px 0px 302px 0px 297px 240px 236px 240px', '302px 0px 332px 0px 327px 240px 297px 240px', '332px 0px 401px 0px 396px 240px 327px 240px', '401px 0px 464px 0px 459px 240px 396px 240px', '464px 0px 619px 0px 614px 240px 459px 240px'],
    entra: [[0,0,0,0,0,1,0,0,0,.8,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1], [0,0,0,0,0,0,0,.5,1,1,0,.6,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1], [0,0,0,0,0,0,0,0,0,0,.4,1,1,0,0,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1], [0,0,0,0,0,0,0,0,0,0,.7,.8,1,0,.7,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1], [0,0,0,0,0,0,0,0,0,0,0,.7,0,1,0,.2,1,1,1,1,1,1,1,1,1,1,1,1,1,1], [0,0,0,0,0,0,0,0,0,0,0,0,1,1,0,0,1,1,1,1,1,1,1,1,1,1,1,1,1,1], [0,0,0,0,0,0,0,0,0,0,0,0,0,0,.2,1,1,0,0,1,1,1,1,1,1,1,1,1,1,1], [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,1,0,0,1,1,1,1,1,1,1,1,1,1,1]],
    sai: [[1,1,.8,0,0,0,0,0,0,0], [1,1,1,0,.8,0,0,0,0,0], [1,1,1,1,1,1,0,0,0,0], [1,1,1,1,1,0,.8,0,0,0], [1,1,1,1,1,1,.8,0,0,0], [1,1,1,1,1,1,0,.8,0,0], [1,1,1,1,1,1,1,1,.8,0], [1,1,1,1,1,1,1,1,0,.8,0]]
  },
  musica: {
    caixa: [237, 424, 473, 548],
    negrito: [229, 422, 478, 548],
    letras: ['-39px 0px 67px 0px 65px 124px -41px 124px', '67px 0px 101px 0px 98px 124px 65px 124px', '101px 0px 133px 0px 130px 124px 98px 124px', '133px 0px 148px 0px 146px 124px 130px 124px', '148px 0px 179px 0px 177px 124px 146px 124px', '179px 0px 277px 0px 275px 124px 177px 124px'],
    entra: [[0,0,0,0,0,0,0,.7,0,1,1,0,0,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1], [0,0,0,0,0,0,0,0,0,0,1,1,.2,1,0,.6,1,1,1,1,1,1,1,1,1,1,1,1,1,1], [0,0,0,0,0,0,0,0,0,0,0,0,1,.8,.5,0,0,.4,1,1,1,1,1,1,1,1,1,1,1,1], [0,0,0,0,0,0,0,0,0,0,0,0,0,1,1,.5,.8,0,.8,1,1,1,1,1,1,1,1,1,1,1], [0,0,0,0,0,0,0,0,0,0,0,0,0,.7,0,0,1,0,0,.8,1,1,1,1,1,1,1,1,1,1], [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,1,.2,1,0,.6,1,1,1,1,1,1,1]],
    sai: [[1,1,.3,0,0,0,0,0,0,0], [1,0,0,.7,0,0,0,0,0,0], [1,1,1,1,.8,.7,0,0,0,0], [1,1,1,1,1,1,0,0,.7,0], [1,1,1,1,1,1,1,.7,0,0], [1,1,1,1,1,1,0,0,.7,.7,0]]
  },
  efeitos: {
    caixa: [237, 548, 494, 662],
    negrito: [230, 548, 501, 662],
    letras: ['-38px 0px 62px 0px 59px 114px -42px 114px', '62px 0px 93px 0px 89px 114px 59px 114px', '93px 0px 123px 0px 120px 114px 89px 114px', '123px 0px 139px 0px 136px 114px 120px 114px', '139px 0px 169px 0px 165px 114px 136px 114px', '169px 0px 200px 0px 196px 114px 165px 114px', '200px 0px 299px 0px 295px 114px 196px 114px'],
    entra: [[0,0,0,0,0,0,0,0,1,0,1,0,.7,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1], [0,0,0,0,0,0,0,0,0,0,.8,1,.6,0,.4,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1], [0,0,0,0,0,0,0,0,0,0,0,.6,0,.4,0,0,1,1,1,1,1,1,1,1,1,1,1,1,1,1], [0,0,0,0,0,0,0,0,0,0,0,0,1,1,1,0,1,1,1,1,1,1,1,1,1,1,1,1,1,1], [0,0,0,0,0,0,0,0,0,0,0,0,0,0,.2,0,0,0,0,1,1,1,1,1,1,1,1,1,1,1], [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,1,1,0,.8,1,1,1,1,1,1,1,1,1,1], [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,1,0,.7,1,1,1,1,1,1,1]],
    sai: [[1,.8,0,0,0,0,0,0,0,0], [1,0,0,.8,.8,0,0,0,0,0], [1,1,1,1,.6,0,0,0,0,0], [1,1,1,1,1,0,0,.7,.7,0], [1,1,1,1,1,1,1,.8,0,0], [1,1,1,1,0,0,.8,.8,0,0], [1,1,1,1,1,1,1,1,1,.8,0]]
  },
  intro: {
    caixa: [237, 669, 442, 783],
    negrito: [230, 668, 447, 782],
    letras: ['-40px 0px 44px 0px 44px 114px -40px 114px', '44px 0px 82px 0px 82px 114px 44px 114px', '82px 0px 112px 0px 112px 114px 82px 114px', '112px 0px 144px 0px 144px 114px 112px 114px', '144px 0px 245px 0px 245px 114px 144px 114px'],
    entra: [[0,0,0,0,0,0,0,0,.3,1,0,1,1,.4,1,0,0,0,0,.7,1,1,1,1,1,1,1,1,1,1], [0,0,0,0,0,0,0,0,.3,1,0,1,1,.4,1,0,0,0,0,.7,1,1,1,1,1,1,1,1,1,1], [0,0,0,0,0,0,0,0,.3,1,0,1,1,.4,1,0,0,0,0,.7,1,1,1,1,1,1,1,1,1,1], [0,0,0,0,0,0,0,0,.3,1,0,1,1,.4,1,0,0,0,0,.7,1,1,1,1,1,1,1,1,1,1], [0,0,0,0,0,0,0,0,.3,1,0,1,1,.4,1,0,0,0,0,.6,1,1,1,1,1,1,1,1,1,1]],
    sai: [[1,1,1,1,1,1,.7,.7,0,0], [1,1,1,1,1,1,.7,.7,0,0], [1,1,1,1,1,1,.7,.7,0,0], [1,1,1,1,1,1,.7,.7,0,0], [1,1,1,1,1,1,.7,.7,0,0]]
  },
  voltar: {
    caixa: [241, 857, 436, 953],
    negrito: [235, 856, 442, 953],
    letras: ['-36px 0px 52px 0px 44px 96px -44px 96px', '52px 0px 79px 0px 71px 96px 44px 96px', '79px 0px 101px 0px 93px 96px 71px 96px', '101px 0px 122px 0px 114px 96px 93px 96px', '122px 0px 148px 0px 139px 96px 114px 96px', '148px 0px 239px 0px 231px 96px 139px 96px'],
    entra: [[0,.6,1,1,0,1,0,0,0,0,0,.6,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1], [0,.6,1,1,0,1,0,0,0,0,0,.6,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1], [0,.6,1,1,0,1,0,0,0,0,0,.6,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1], [0,.6,1,1,0,1,0,0,0,0,0,.6,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1], [0,.6,1,1,0,1,0,0,0,0,0,.6,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1], [0,.6,1,1,0,1,0,0,0,0,0,.6,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1]],
    sai: [[.2,.2,.2,.2,.6,.6,.6,.6,0,0], [.2,.2,.2,.2,.6,.6,.6,.6,0,0], [.2,.2,.2,.2,.6,.6,.6,.6,0,0], [.2,.2,.2,.2,.6,.6,.6,.6,0,0], [.2,.2,.2,.2,.6,.6,.6,.6,0,0], [.2,.2,.2,.2,.6,.6,.6,.6,0,0]]
  },
};

const QUADRO = 1 / 25;
const CFG_CONGELA = 3.0;        // segundo do fundo em que a fumaça já entrou toda (fica parado daqui)
// Pincelada do título (largura 1067px): borda direita em px do recorte, medida quadro a quadro
// no vídeo de referência. Entra dos 0,76s a 1,0s e sai dos 2,60s aos 2,76s.
const TITULO_LARGURA = 1067;
// A pincelada fica na tela até o jogador sair (VOLTAR); aí recolhe da direita para a esquerda
// com a mesma curva do vídeo (TITULO_SAI, em segundos a partir do início da saída).
const TITULO_BORDA = [[0, 0], [0.76, 0], [0.80, 415], [0.84, 593], [0.88, 736], [0.92, 835],
  [0.96, 908], [1.00, 1067]];
const TITULO_SAI = [[0, 1067], [0.04, 803], [0.08, 593], [0.12, 398], [0.16, 0]];
const CFG_LIBERA = 1.0;         // toques liberados quando as letras terminam de acender
const CFG_SAIDA = 0.45;         // duração da saída: letras apagam e o fundo some
const TRACOS = 10;
const TRACO_PASSO = 74;         // 56px de traço + 18px de vão
const TRACO_MARGEM = 9;         // folga da barra antes do 1º traço
const INTERVALO_SOM_EFEITO = 0.12;   // segundos entre sons de teste ao arrastar EFEITOS
const LUZ_ENTRA = [{ clipPath: 'inset(0 100% 0 0)', opacity: 0.6 }, { clipPath: 'inset(0 0% 0 0)', opacity: 1 }];
// Pincelada do VOLTAR (largura 607px): borda direita em fração da largura, medida no vídeo
// de referência — entra em 0,2s rápida no começo; recolhe na saída da tela.
const VOLTAR_LARGURA = 607;
const VOLTAR_ENTRA = [[0, 0], [0.1, 0.2], [0.3, 0.55], [0.5, 0.72], [0.7, 0.86], [1, 1]];
const VOLTAR_SAI = [[0, 1], [0.16, 1], [0.20, 0.96], [0.24, 0.93], [0.28, 0.80], [0.32, 0.51], [0.36, 0.23], [0.40, 0]];
const cortePincel = (f) => 'inset(0 ' + Math.round(VOLTAR_LARGURA * (1 - f)) + 'px 0 0)';

const letrasCfg = {};           // nome da palavra -> [img de cada letra]
let cfgAtiva = null;            // linha selecionada da Settings
let cfgAnims = [];              // animações da tela (para cancelar ao sair)
let cfgSaindo = false;
let ultimoSomEfeito = 0;

// ---------- MONTAGEM: cada letra é a imagem da palavra recortada ----------
document.querySelectorAll('#tela-settings .cfg-palavra').forEach((caixa) => {
  const nome = caixa.dataset.palavra;
  const p = CFG_PALAVRAS[nome];
  const [x0, y0, x1, y1] = p.caixa;
  Object.assign(caixa.style, { left: x0 + 'px', top: y0 + 'px', width: (x1 - x0) + 'px', height: (y1 - y0) + 'px' });
  letrasCfg[nome] = p.letras.map((poligono) => {
    const img = caixa.appendChild(document.createElement('img'));
    img.src = 'img/cfg-' + nome + '.png';
    img.alt = '';
    img.style.clipPath = img.style.webkitClipPath = 'polygon(' + poligono.replace(/px (\d+)px ?/g, 'px $1px,').replace(/,$/, '') + ')';
    return img;
  });
  const negrito = caixa.parentNode.querySelector('.cfg-negrito');
  if (negrito && p.negrito) {
    const [a, b, c, d] = p.negrito;
    Object.assign(negrito.style, { left: a + 'px', top: b + 'px', width: (c - a) + 'px', height: (d - b) + 'px' });
  }
});
['musica', 'efeitos'].forEach((canal) => {
  const barra = $('cfg-' + canal).querySelector('.cfg-barra');
  for (let i = 0; i < TRACOS; i++) barra.appendChild(document.createElement('div')).className = 'cfg-traco';
});

// ---------- AJUDANTES ----------
// Opacidade quadro a quadro (cada valor dura 1/25 s), começando daqui a "atraso" segundos.
function animaQuadros(el, valores, atraso = 0) {
  const n = valores.length;
  const quadros = valores.map((o, i) => ({ offset: i / n, opacity: o, easing: 'steps(1, end)' }));
  quadros.push({ offset: 1, opacity: valores[n - 1] });
  const a = el.animate(quadros, { delay: atraso * 1000, duration: n * QUADRO * 1000, fill: 'both' });
  cfgAnims.push(a);
  return a;
}
const ultimaCurva = (nome, tipo) => { const c = CFG_PALAVRAS[nome][tipo]; return c[c.length - 1]; };
const linhaCfg = (nome) => $('cfg-' + nome);

function desenhaSettings() {
  ['musica', 'efeitos'].forEach((canal) => {
    linhaCfg(canal).querySelectorAll('.cfg-traco').forEach((t, i) => t.classList.toggle('aceso', i < CONFIG[canal]));
  });
  $('cfg-ver').classList.toggle('aceso', !CONFIG.pularIntro);
  $('cfg-pular').classList.toggle('aceso', CONFIG.pularIntro);
}

// ---------- SELEÇÃO: faixa de luz + palavra em negrito (VOLTAR: pincelada do menu) ----------
function marcaLinha(nome, liga) {
  const linha = linhaCfg(nome);
  linha.classList.toggle('ativa', liga);
  if (nome === 'voltar') {
    const img = linha.querySelector('.cfg-pincel-voltar');
    const atual = getComputedStyle(img).clipPath;
    img.getAnimations().forEach((a) => a.cancel());
    cfgAnims.push(liga
      ? img.animate(VOLTAR_ENTRA.map(([o, f]) => ({ offset: o, clipPath: cortePincel(f) })), { duration: 200, fill: 'forwards' })
      : img.animate([{ clipPath: atual }, { clipPath: cortePincel(0) }], { duration: 80, easing: 'ease-in', fill: 'forwards' }));
    return;
  }
  const luz = linha.querySelector('.cfg-luz');
  luz.getAnimations().forEach((a) => a.cancel());
  if (liga) cfgAnims.push(luz.animate(LUZ_ENTRA, { duration: 200, easing: 'ease-out', fill: 'forwards' }));
}

function selecionaCfg(nome) {
  const nova = nome || null;
  if (nova === cfgAtiva) return;
  if (cfgAtiva) marcaLinha(cfgAtiva, false);
  if (nova) marcaLinha(nova, true);
  cfgAtiva = nova;
}

// ---------- ENTRADA ----------
function abreSettings() {
  cfgAnims.forEach((a) => a.cancel());
  cfgAnims = [];
  if (cfgAtiva) linhaCfg(cfgAtiva).classList.remove('ativa');
  cfgAtiva = null;
  cfgSaindo = false;
  desenhaSettings();
  mostraTela('tela-settings');

  const fundo = $('cfg-fundo');
  fundo.style.opacity = 1;
  fundo.currentTime = 0;
  fundo.play().catch(() => { fundo.muted = true; fundo.play(); });
  const congela = () => {           // para o fundo quando a entrada termina (se ainda não saiu)
    if (cfgSaindo) return;
    if (fundo.currentTime >= CFG_CONGELA - 0.02) { fundo.pause(); return; }
    if (fundo.requestVideoFrameCallback) fundo.requestVideoFrameCallback(congela);
    else requestAnimationFrame(congela);
  };
  congela();

  // letras acendendo, como no vídeo
  Object.keys(letrasCfg).forEach((nome) => {
    letrasCfg[nome].forEach((img, i) => animaQuadros(img, CFG_PALAVRAS[nome].entra[i]));
  });
  // controles da direita acendem junto com a última letra da palavra da linha
  ['musica', 'efeitos', 'intro'].forEach((nome) => {
    animaQuadros(linhaCfg(nome).querySelector('.cfg-controle'), ultimaCurva(nome, 'entra'));
  });
  const total = TITULO_BORDA[TITULO_BORDA.length - 1][0];
  cfgAnims.push($('cfg-pincel-titulo').animate(TITULO_BORDA.map(([t, x]) => ({
    offset: t / total, clipPath: 'inset(0 ' + (TITULO_LARGURA - x) + 'px 0 0)' })), { duration: total * 1000, fill: 'both' }));
  at(CFG_LIBERA, () => { if (!cfgSaindo) ocupado = false; });
}

// ---------- SAÍDA (2º toque em VOLTAR) ----------
// As letras apagam piscando, a pincelada do VOLTAR recolhe e o fundo some junto.
// Com a tela preta, o menu principal volta.
function saiDaSettings() {
  if (ocupado) return;
  ocupado = true;
  cfgSaindo = true;
  SOM.tocar('saida');

  Object.keys(letrasCfg).forEach((nome) => {
    letrasCfg[nome].forEach((img, i) => { img.getAnimations().forEach((a) => a.cancel()); animaQuadros(img, CFG_PALAVRAS[nome].sai[i]); });
  });
  ['musica', 'efeitos', 'intro', 'voltar'].forEach((nome) => {
    const linha = linhaCfg(nome);
    const curva = ultimaCurva(nome, 'sai');
    ['.cfg-controle', '.cfg-negrito', '.cfg-luz', '.cfg-borda'].forEach((sel) => {
      const el = linha.querySelector(sel);
      if (!el) return;
      // a curva de saída multiplica a opacidade atual
      const base = parseFloat(getComputedStyle(el).opacity) || 0;
      el.getAnimations().forEach((a) => { if (a.effect && a.effect.getKeyframes().some((k) => 'opacity' in k)) a.cancel(); });
      animaQuadros(el, curva.map((v) => +(v * base).toFixed(2)));
    });
  });
  const pincelVoltar = linhaCfg('voltar').querySelector('.cfg-pincel-voltar');
  pincelVoltar.getAnimations().forEach((a) => a.cancel());
  cfgAnims.push(pincelVoltar.animate(VOLTAR_SAI.map(([t, f]) => ({ offset: t / 0.40, clipPath: cortePincel(f) })),
    { duration: 400, fill: 'forwards' }));

  // a pincelada do título recolhe da direita para a esquerda, como as outras pinceladas
  const pincelTitulo = $('cfg-pincel-titulo');
  pincelTitulo.getAnimations().forEach((a) => a.cancel());
  const fimTitulo = TITULO_SAI[TITULO_SAI.length - 1][0];
  cfgAnims.push(pincelTitulo.animate(TITULO_SAI.map(([t, x]) => ({
    offset: t / fimTitulo, clipPath: 'inset(0 ' + (TITULO_LARGURA - x) + 'px 0 0)' })), { duration: fimTitulo * 1000, fill: 'forwards' }));
  const fundo = $('cfg-fundo');
  cfgAnims.push(fundo.animate([{ opacity: 1 }, { opacity: 0 }], { duration: CFG_SAIDA * 1000, easing: 'ease-in', fill: 'forwards' }));
  at(CFG_SAIDA + 0.05, () => {
    fundo.pause();
    cfgAnims.forEach((a) => a.cancel());
    cfgAnims = [];
    fundo.style.opacity = 0;
    if (cfgAtiva) linhaCfg(cfgAtiva).classList.remove('ativa');
    cfgAtiva = null;
    voltaAoMenu();
    at(0.8, () => { ocupado = false; });
  });
}

// ---------- TOQUES ----------
// o som pode estar suspenso se o aparelho pausou o áudio: retoma no primeiro toque
$('tela-settings').addEventListener('pointerdown', () => {
  if (SOM.ctx && SOM.ctx.state === 'suspended') SOM.ctx.resume();
});

// Toque na palavra: seleciona (pincelada + negrito), como no menu. No VOLTAR, o 2º toque confirma.
['musica', 'efeitos', 'intro', 'voltar'].forEach((nome) => {
  linhaCfg(nome).querySelector('.cfg-toque').addEventListener('click', () => {
    if (ocupado) return;
    if (nome === 'voltar' && cfgAtiva === 'voltar') { saiDaSettings(); return; }
    if (cfgAtiva !== nome) { somDeBotao(); selecionaCfg(nome); }
  });
});

// nível (0 a 10) sob o dedo: à esquerda do 1º traço = 0; os vãos contam para o traço anterior
function nivelNaBarra(barra, clientX) {
  const rect = barra.getBoundingClientRect();
  const escala = rect.width / barra.offsetWidth || 1;
  const x = (clientX - rect.left) / escala;
  if (x < TRACO_MARGEM) return 0;
  return Math.min(TRACOS, Math.floor((x - TRACO_MARGEM) / TRACO_PASSO) + 1);
}

function mudaNivel(canal, nivel) {
  if (nivel === CONFIG[canal]) return;
  SOM.volume(canal, nivel);
  desenhaSettings();
  if (canal === 'efeitos' && SOM.ctx) {
    const agora = SOM.ctx.currentTime;
    if (agora - ultimoSomEfeito >= INTERVALO_SOM_EFEITO) { ultimoSomEfeito = agora; somDeBotao(); }
  }
}

['musica', 'efeitos'].forEach((canal) => {
  const barra = linhaCfg(canal).querySelector('.cfg-barra');
  let arrastando = false;
  const move = (e) => { mudaNivel(canal, nivelNaBarra(barra, e.clientX)); };
  barra.addEventListener('pointerdown', (e) => {
    if (ocupado) return;
    arrastando = true;
    try { barra.setPointerCapture(e.pointerId); } catch (err) {}
    selecionaCfg(canal);
    move(e);
  });
  barra.addEventListener('pointermove', (e) => {
    if (!arrastando || ocupado) return;
    e.preventDefault();
    move(e);
  });
  const solta = () => {
    if (!arrastando) return;
    arrastando = false;
    salvaConfig();
  };
  barra.addEventListener('pointerup', solta);
  barra.addEventListener('pointercancel', solta);
  barra.addEventListener('lostpointercapture', solta);
});

// INTRO: toque em VER ou PULAR escolhe a opção (e seleciona a linha)
[['cfg-ver', false], ['cfg-pular', true]].forEach(([id, pular]) => {
  $(id).addEventListener('click', () => {
    if (ocupado) return;
    if (cfgAtiva !== 'intro') { somDeBotao(); selecionaCfg('intro'); }
    if (CONFIG.pularIntro === pular) return;
    CONFIG.pularIntro = pular;
    desenhaSettings();
    salvaConfig();
  });
});
