#!/usr/bin/env python3
"""Regenera app/src/main/assets/www/sons.js a partir da pasta som/.

Cada arquivo som/<nome>.m4a vira SONS_DADOS.<nome> (base64), para o jogo
tocar os sons mesmo abrindo o index.html direto do computador.
Mantém a ordem atual do sons.js; sons novos entram no fim.

Uso (da raiz do repositório):  python3 ferramentas/gerar-sons.py
"""
import base64
import pathlib
import re

WWW = pathlib.Path(__file__).resolve().parent.parent / "app/src/main/assets/www"
SOM = WWW / "som"
SAIDA = WWW / "sons.js"

arquivos = {p.stem: p for p in SOM.glob("*.m4a")}
ordem_atual = re.findall(r"^  (\w+): 'data:", SAIDA.read_text(), re.M) if SAIDA.exists() else []
ordem = [n for n in ordem_atual if n in arquivos] + sorted(n for n in arquivos if n not in ordem_atual)

linhas = [
    "// Sons do jogo embutidos (assim funcionam até abrindo o index.html direto do computador).",
    "// Gerado a partir da pasta som/ — não precisa editar.",
    "const SONS_DADOS = {",
]
for nome in ordem:
    b64 = base64.b64encode(arquivos[nome].read_bytes()).decode()
    linhas.append(f"  {nome}: 'data:audio/mp4;base64,{b64}',")
linhas.append("};")
SAIDA.write_text("\n".join(linhas) + "\n")

removidos = sorted(set(ordem_atual) - set(arquivos))
print(f"sons.js: {len(ordem)} sons ({SAIDA.stat().st_size // 1024} KB): {', '.join(ordem)}")
if removidos:
    print("Saíram do sons.js (não existem mais em som/):", ", ".join(removidos))
