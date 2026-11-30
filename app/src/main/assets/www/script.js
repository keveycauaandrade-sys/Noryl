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

const SOM = {
  ctx: null, buffers: {}, trilha: null, agendados: [],
  iniciar() {                       // chamado no primeiro toque (libera o som)
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.ctx.resume && this.ctx.resume();
    // decodifica os sons só depois de 2s, para não atrasar o começo da intro
    setTimeout(() => this.carregar(), 2000);
  },
  carregar() {
    Object.entries(SONS_DADOS).forEach(([nome, url]) => {
      fetch(url).then((r) => r.arrayBuffer())
        .then((b) => new Promise((ok, erro) => this.ctx.decodeAudioData(b, ok, erro)))
        .then((buf) => { this.buffers[nome] = buf; })
        .catch(() => {});
    });
  },
  // toca um som daqui a "atraso" segundos, começando "offset" segundos dentro do arquivo
  tocar(nome, atraso = 0, offset = 0, opcoes = {}) {
    const buf = this.buffers[nome];
    if (!this.ctx || !buf) return null;
    const fonte = this.ctx.createBufferSource();
    fonte.buffer = buf;
    if (opcoes.loop) fonte.loop = true;
    const ganho = this.ctx.createGain();
    ganho.gain.value = opcoes.volume ?? 1;
    fonte.connect(ganho).connect(this.ctx.destination);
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
    const fonte = this.tocar('trilha', atraso, 0, { loop: true });
    if (!fonte) return;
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
$('tela-inicio').addEventListener('click', () => {
  // No navegador pede tela cheia; no app Android ele já abre em tela cheia (?app=1)
  const noApp = location.search.includes('app=1');
  const pedirTelaCheia = document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen;
  if (!noApp) {
    try { pedirTelaCheia && pedirTelaCheia.call(document.documentElement).catch?.(() => {}); } catch (e) {}
  }
  iniciaIntro();          // primeiro de tudo: a intro começa na hora
  SOM.iniciar();          // libera o som (os efeitos são preparados depois que a intro já está rodando)
}, { once: true });


// ===================================================================
// TELA 1 — VÍDEO DE APRESENTAÇÃO (com botão discreto de pular)
// ===================================================================
let introAcabou = false;

function iniciaIntro() {
  const video = $('intro-video');
  video.controls = false;
  mostraTela('tela-intro');
  video.currentTime = 0;
  video.play().catch(() => { video.muted = true; video.play(); }); // se o som for bloqueado, roda mudo
  // a cena do título começa a carregar só quando a intro já está rodando
  video.addEventListener('playing', () => at(2.5, () => { if (!introAcabou) $('cena').load(); }), { once: true });
  at(3, () => $('pular').classList.add('visivel'));
  video.addEventListener('ended', () => fimDaIntro(false), { once: true });
  // Se o aparelho abrir o vídeo no player dele e o jogador fechar, segue para o título
  video.addEventListener('webkitendfullscreen', () => fimDaIntro(true), { once: true });
}

$('pular').addEventListener('click', (e) => {
  e.stopPropagation();
  $('pular').classList.remove('visivel');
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
  mostraTela('tela-menu');
  iniciaTelaTitulo();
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

function iniciaTelaTitulo() {
  const cena = $('cena');
  cena.currentTime = 0;
  ['loop-a', 'loop-b', 'saida'].forEach((id) => $(id).load());   // deixa o loop e a saída carregando
  at(PRETO, () => {
    // rádio na tela preta e a trilha aos 3,2s (logo antes da interface surgir), em loop
    cena.addEventListener('playing', () => {
      SOM.tocar('radio', 0.07);
      SOM.comecarTrilha(3.2);
    }, { once: true });
    cena.play().catch(() => { cena.muted = true; cena.play(); });
    pausaEm(cena, PAUSA, () => { podeTocarTitulo = true; });
  });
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

$('tela-menu').addEventListener('click', () => {
  if (!podeTocarTitulo) return;
  podeTocarTitulo = false;
  transicaoParaMenu();
});

// ===================================================================
// TRANSIÇÃO PARA O MENU (no toque o vídeo continua; os botões entram por cima)
// Os tempos dos botões são os do vídeo, contados a partir de onde ele está.
// ===================================================================
function transicaoParaMenu() {
  const cena = $('cena');
  cena.addEventListener('playing', () => {
    const agora = cena.currentTime;
    SOM.tocar('transicao', 7.25 - agora);   // título subindo (aos 7,25s do vídeo)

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
const SONS_BOTAO = [['botao1', 0.121], ['botao2', 0.128], ['botao3', 0.093]];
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

$('tela-provisoria').addEventListener('click', () => {
  if (ocupado) return;
  ocupado = true;
  cortina(true);
  at(0.85, () => {
    voltaAoMenu();
    cortina(false);
    at(0.8, () => { ocupado = false; });
  });
});
