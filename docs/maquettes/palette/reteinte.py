# -*- coding: utf-8 -*-
"""Reteinte des maquettes sur la palette d'Antoine.

Regle : les gris bleutes (fonds, filets) prennent la TEINTE du noir de la palette
(#081A19, h=177). Les couleurs saturees sont rabattues sur le role le plus proche —
le jaune « au travail » devient BLEU (en marche), le rouge reste l'alerte.
"""
import re, colorsys, io, os

def hex2rgb(h): return tuple(int(h[i:i+2],16)/255.0 for i in (0,2,4))
def rgb2hex(r,g,b): return '#%02x%02x%02x'%tuple(max(0,min(255,int(round(c*255)))) for c in (r,g,b))

BLEU   = '#6f6bff'   # bleu de la palette, eclairci pour rester lisible sur fond sombre
BLEU_P = '#1912ea'   # bleu plein, pour les aplats
ROUGE  = '#f02c10'
MAGE   = '#c135eb'
ENCRE  = '#dadfe5'
DIM    = '#7e918f'

TABLE = {
 '#07090d':'#030a09','#0a0d13':'#081a19','#080b10':'#081a19','#05070a':'#040e0d',
 '#10151e':'#0c2322','#141b26':'#112c2a','#1d2635':'#1b3a37','#e6ecf5':ENCRE,
 '#78889d':DIM,'#4f8be3':BLEU,'#7bc96f':'#9fb3b1','#f2c94c':BLEU,'#fdf799':BLEU,
 '#b98cff':MAGE,'#e05c52':ROUGE,'#eb7b70':'#f0776a','#f85149':ROUGE,'#ff7b72':ROUGE,
 '#d2a8ff':MAGE,'#79c0ff':BLEU,'#7ee787':'#9fb3b1','#ffa657':ROUGE,'#f0883e':ROUGE,
 '#c0433a':'#93271a','#c9d4e1':ENCRE,'#c8d3e0':ENCRE,
 # couleurs de projet : la palette en fournit trois, la quatrieme est l'encre
 '#e0574f':ROUGE,'#5aa7e0':BLEU,'#e8b64c':MAGE,
 # fonds d'etat
 '#1b1507':'#2a0c06','#6a4d14':'#7a2416','#d9c48a':'#f0998a','#e3c477':'#f0998a',
 '#121b29':'#0f2d2b','#2f5d9e':'#1912ea','#6ba4e8':BLEU,'#8fc0f0':BLEU,
 '#1e2a1c':'#0f2d2b','#2f4a2c':'#1b4a46','#2a1a1a':'#2a0c06','#4a2a28':'#7a2416','#e98078':'#f0776a',
 '#17122a':'#200a29','#38275c':'#4a1a5c','#241c3a':'#25102c',
 '#1a1316':'#210b08','#4a2b29':'#6b2014',
 '#4e7a4a':'#8fa3a1','#466b43':'#8fa3a1','#3d6b45':'#8fa3a1','#4f7f55':'#8fa3a1','#2e5c33':'#1b4a46','#9ab08a':'#9fb3b1','#cfe0b8':ENCRE,'#141b12':'#0f2d2b',
}
def reteinte(h):
    h=h.lower()
    if h in TABLE: return TABLE[h]
    r,g,b = hex2rgb(h[1:])
    hh,l,s = colorsys.rgb_to_hls(r,g,b)
    deg = hh*360
    chroma = max(r,g,b)-min(r,g,b)
    # LE CHROMA, PAS LA SATURATION HLS : #0b1017 est un noir bleute, donc un FOND,
    # mais sa saturation HLS vaut .35 (elle se mesure sur un ecart minuscule) et il
    # partait en bleu franc — colonne entiere repeinte.
    if chroma < .17:                             # gris / quasi-noir -> vert sombre
        ns = min(.42, s+.16) if l < .55 else s*.5
        nr,ng,nb = colorsys.hls_to_rgb(177/360.0, l, ns)
        return rgb2hex(nr,ng,nb)
    if 20 <= deg <= 70:  return ROUGE            # jaunes / ambres
    if 70 <= deg <= 170: return '#9fb3b1'        # verts
    if 170 <= deg <= 260: return BLEU            # bleus
    if 260 <= deg <= 330: return MAGE            # violets
    return ROUGE

RX = re.compile(r'(?<![&\w])#[0-9a-fA-F]{6}\b')  # (?<!&) : &#128276; est une entite, pas une couleur
def passe(src, dst):
    s = io.open(src,encoding='utf-8').read()
    s = RX.sub(lambda m: reteinte(m.group(0)), s)
    # le bouton plein et les selections prennent le bleu FRANC de la palette
    s = s.replace(u'border-color:#1912ea;color:#6f6bff', u'border-color:#1912ea;color:#8f8cff')
    io.open(dst,'w',encoding='utf-8').write(s)

for f in ['s.css','v5.html','c1.html','c3.html','c4.html']:
    passe('/tmp/maq/'+f, '/tmp/maq/pal/'+f)
print('reteinte ok')
