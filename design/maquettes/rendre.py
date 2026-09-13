#!/usr/bin/env python3
"""Rend les maquettes en PNG et les pousse dans le flux du telephone.

Deux choses que le hook exige et qu'on oublie : l'image doit etre DANS
`~/.claude/phone_director/charts/`, et porter la marque `<image>.by` au nom de
l'agent — sans elle, rien ne remonte.
"""
import os, subprocess, sys, tempfile
import icons

CHR = os.environ.get('PD_CHROME', '/usr/local/bin/chs')
OUT = os.path.expanduser('~/.claude/phone_director/charts')
ICI = os.path.dirname(os.path.abspath(__file__))
AG = os.environ.get('PHONE_DIRECTOR_AGENT_ID', '')

for arg in sys.argv[1:]:
    # `nom:hauteur` — la fenetre epouse la maquette, sinon le PNG finit sur un grand vide
    nom, _, h = arg.partition(':')
    h = h or '820'
    src = os.path.join(ICI, nom + '.html')
    # les icones sont injectees dans une COPIE : la maquette garde ses marqueurs lisibles
    html = icons.inject(open(src, encoding='utf8').read())
    tmp = os.path.join(ICI, '.' + nom + '.rendu.html')
    open(tmp, 'w', encoding='utf8').write(html)
    png = os.path.join(OUT, nom + '.png')
    subprocess.run([CHR, '--headless', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
                    '--force-device-scale-factor=1.6', '--screenshot=' + png,
                    '--window-size=1500,' + h, 'file://' + tmp],
                   check=True, capture_output=True)
    os.remove(tmp)
    if AG:
        open(png + '.by', 'w').write(AG)
    print(png, os.path.getsize(png), 'octets')
