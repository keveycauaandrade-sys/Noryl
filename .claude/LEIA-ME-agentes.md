# Agentes do NORYL (Claude Code)

Já instalados neste repositório em `.claude/agents/`. O contexto do projeto que todos leem está em `CLAUDE.md`.

| Agente | Modelo | Para quê |
|---|---|---|
| designer | Opus | Planejar telas/mecânicas (New Game, Settings, save) e dividir em passos |
| localizador | Haiku | Achar funções, tempos e assets gastando pouco |
| programador | Sonnet | Implementar um passo definido em HTML/CSS/JS |
| revisor | Sonnet | Caçar bugs: toque duplo, timers soltos, vídeo/som no celular |
| balanceador | Sonnet | Afinar tempos (sincronia vídeo/som), volumes e números de gameplay |
| artes-assets | Haiku | Colocar PNG/MP4/M4A no lugar, regenerar `sons.js`, ligar no HTML |

## Fluxo econômico
1. "use o designer para planejar a tela de Settings"
2. "use o programador para fazer o passo 1" (repita por passo)
3. "use o revisor no que mudou"
4. Dúvida de "onde está X?" → localizador.
5. Som novo → artes-assets (ele roda `python3 ferramentas/gerar-sons.py`).

Confira com `/agents`. Se o seu plano não incluir Opus, troque `model: opus` por `model: sonnet` no designer.
