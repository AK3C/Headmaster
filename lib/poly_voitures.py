#!/usr/bin/env python3
"""Les cinq voitures du garage : silhouette, livree, phares.

CE QUE LA CAMERA DU JEU VOIT — et c'est tout ce qui compte : elle est DERRIERE la
voiture et bas. Un long capot, un pare-brise incline : invisibles. Ce qui se lit de la,
dans cet ordre : hauteur et largeur de l'aileron, largeur des hanches, hauteur de malle,
pente de lunette, et la couleur. Les cinq sont donc separees d'abord par la POUPE.

LES MESURES SONT CELLES DU JEU, relevees dans son `car.glb` et pas devinees :
  — roue : rayon **0,33**, demi-largeur **0,17** ;
  — essieux : **z = +1,38 a l'avant, −1,56 a l'arriere** (c'est l'etendue du maillage
    `Suspension`), centre a **x = ±0,58**, donc l'exterieur du pneu a 0,75 ;
  — `Collision` : x ±0,75, y −0,35 a 0,38, z −1,98 a 1,67.
La carrosserie doit donc aller de **−1,90 a 1,62** pour couvrir ses roues : raccourcie,
elle les laisse a nu et la voiture a l'air d'un chariot.

LES COULEURS SONT LES NOTRES. Le jeu repeint ses materiaux (`Main`...) avec le
`carStyle` du joueur ; les materiaux qu'on APPORTE, il ne les connait pas et n'y touche
pas. C'est ce qui donne une Supra orange et une M3 bleu et blanc au lieu de cinq
voitures de la meme teinte — au prix assume que le Garage du jeu n'a plus d'effet
dessus.
"""
import os

from poly_carrosserie import materiau
from poly_forme import aileron, coque, disque, jupe, plaque, section, vitrage

SOL = -0.34
NEZ, POUPE = 1.62, -1.90
AV, AR = 1.38, -1.56          # les essieux, mesures sur la suspension du jeu

# ----------------------------------------------------------------- la palette
NOIR = materiau('PdNoir', (0.055, 0.058, 0.07), 0.0, 0.55)
VITRE = materiau('PdVitre', (0.035, 0.045, 0.065), 0.1, 0.15)
CHROME = materiau('PdChrome', (0.80, 0.82, 0.86), 1.0, 0.18)
PHARE = materiau('PdPhare', (0.95, 0.95, 0.92), 0.0, 0.1, (1.0, 0.94, 0.78))
FEU = materiau('PdFeu', (0.75, 0.06, 0.05), 0.0, 0.3, (0.85, 0.05, 0.04))
ORANGE_F = materiau('PdFeuOr', (0.85, 0.42, 0.03), 0.0, 0.3, (0.9, 0.42, 0.02))

ARGENT = materiau('PdArgent', (0.70, 0.72, 0.76), 0.55, 0.28)
ROUGE_F1 = materiau('PdRougeF1', (0.84, 0.08, 0.06), 0.1, 0.30)
# LA SUPRA EST PLUS ROUGE QUE LA SENNA, et c'est volontaire : l'orange papaye de la
# McLaren et l'orange de la Supra se confondaient de dos, qui est le seul angle ou on
# les voit. Deux voitures de la meme teinte dans un garage de cinq, c'est une de perdue.
ORANGE = materiau('PdOrange', (0.86, 0.13, 0.015), 0.2, 0.30)
BLEU = materiau('PdBleu', (0.07, 0.18, 0.52), 0.25, 0.30)
BLANC = materiau('PdBlanc', (0.90, 0.92, 0.95), 0.05, 0.30)
ROUGE = materiau('PdRouge', (0.78, 0.07, 0.06), 0.25, 0.28)


# ----------------------------------------------------------------- les pieces
def _bas_de_caisse(large, bas):
    """Le bas de caisse entre les deux roues, en noir.

    IL N'Y A PAS D'AILES RAPPORTEES, et c'est voulu : une plaque posee au-dessus d'une
    roue se lit comme une PLANCHE, pas comme une hanche. Le galbe se fait dans les
    sections (`large` plus grand aux essieux, `bas_large` creuse dessous) — une
    carrosserie, ca se sculpte, ca ne se decore pas."""
    return [(NOIR, s, f) for s, f in
            jupe(AR + 0.55, AV - 0.55, large - 0.03, bas + 0.14, bas, 0.03)]


def _phares(z, forme, ecart=0.44, y=-0.05, mat=PHARE, taille=0.11):
    """Les optiques. La FORME fait la voiture autant que la silhouette : des ronds
    pour la 911 et la M3, une fente pour la Supra, un coin pour l'Evo."""
    p = []
    for c in (-1, 1):
        x = c * ecart
        if forme == 'rond':
            p.append((mat, *disque(x, y, z, taille, 8, 0.06)))
        elif forme == 'double':
            p.append((mat, *disque(x - c * 0.085, y, z, taille * 0.78, 8, 0.06)))
            p.append((mat, *disque(x + c * 0.085, y, z, taille * 0.70, 8, 0.06)))
        elif forme == 'fente':
            p.append((mat, *plaque((min(x - 0.17, x + 0.17), max(x - 0.17, x + 0.17)),
                                   (y - 0.035, y + 0.035), (z - 0.05, z))))
        elif forme == 'coin':
            p.append((mat, *plaque((min(x - 0.15, x + 0.13), max(x - 0.15, x + 0.13)),
                                   (y - 0.05, y + 0.06), (z - 0.05, z))))
        elif forme == 'bloc':
            p.append((mat, *plaque((min(x - 0.13, x + 0.13), max(x - 0.13, x + 0.13)),
                                   (y - 0.055, y + 0.055), (z - 0.05, z))))
    return p


def _corps(sections, corps, vit=None, vit_bas=None):
    p = [(corps, *coque(sections))]
    if vit:
        p.append((VITRE, *coque(vitrage(vit, 0.05, vit_bas or 0), False, False)))
    return p


def _sorties(z, demi=0.26, bas=SOL + 0.03):
    return [(CHROME, *disque(c * demi, bas + 0.05, z, 0.055, 8, 0.07)) for c in (-1, 1)]


# ----------------------------------------------------------------- 1. la F1
def f1():
    """McLaren : argent, rouge et noir. Quille etroite, pontons, airbox, deux ailes
    qui debordent — de dos, la seule dont on voit le sol SOUS la voiture."""
    s = [
        section(POUPE, SOL + 0.04, -0.08, 0.17),
        section(-1.50, SOL + 0.02, 0.00, 0.22),
        section(-1.05, SOL, 0.04, 0.26),
        section(-0.60, SOL, 0.09, 0.28),
        section(-0.20, SOL, 0.13, 0.27, 0.20),
        section(0.25, SOL, 0.10, 0.25, 0.18),
        section(0.70, SOL, 0.00, 0.22, 0.16),
        section(1.10, SOL + 0.04, -0.06, 0.17, 0.12),
        section(1.40, SOL + 0.10, -0.10, 0.12, 0.08),
        section(NEZ, SOL + 0.16, -0.12, 0.07, 0.05),
    ]
    p = [(ARGENT, *coque(s))]
    for c in (-1, 1):                       # pontons : la largeur d'une F1, vue de dos
        p.append((ARGENT, *plaque((min(c * 0.26, c * 0.66), max(c * 0.26, c * 0.66)),
                                  (SOL, -0.02), (-0.75, 0.55))))
        p.append((ROUGE_F1, *plaque((min(c * 0.30, c * 0.58), max(c * 0.30, c * 0.58)),
                                    (-0.02, 0.10), (-0.60, 0.25))))
        p.append((NOIR, *plaque((min(c * 0.27, c * 0.67), max(c * 0.27, c * 0.67)),
                                (SOL - 0.005, SOL + 0.02), (-0.78, -0.40))))
    p.append((NOIR, *plaque((-0.21, 0.21), (0.13, 0.25), (-0.35, 0.30))))       # cockpit
    p.append((ROUGE_F1, *plaque((-0.16, 0.16), (0.13, 0.44), (-0.92, -0.52))))  # airbox
    p.append((NOIR, *disque(0, 0.34, -0.52, 0.10, 8, 0.05)))                    # son entree
    p += aileron(-1.72, 0.48, 0.66, 0.19, 0.05, 0.09, 0.36)
    p.append((ROUGE_F1, *plaque((-0.66, 0.66), (0.48, 0.53), (-1.89, -1.55))))  # l'aile, rouge
    p.append((ARGENT, *plaque((-0.82, 0.82), (SOL - 0.02, SOL + 0.06), (1.30, 1.58))))
    p.append((NOIR, *plaque((-0.82, 0.82), (SOL - 0.025, SOL - 0.005), (1.30, 1.58))))
    p.append((FEU, *disque(0, -0.02, POUPE + 0.02, 0.07, 8, 0.05)))             # le feu de pluie
    return p


# ---------------------------------------------------------------- 2. la GT3
def gt3():
    """911 argent : la plus BASSE, hanches larges, lunette qui descend d'un trait
    jusqu'a la malle. Quatre optiques rondes, deux devant deux derriere."""
    s = [
        section(POUPE, SOL + 0.02, 0.12, 0.58, 0.50),
        section(-1.62, SOL, 0.20, 0.70, 0.60, None, 0.0, 0.50),
        section(-1.28, SOL, 0.28, 0.74, 0.60, None, 0.0, 0.42),
        section(-0.95, SOL, 0.36, 0.70, 0.54, None, 0.0, 0.52),
        section(-0.60, SOL, 0.42, 0.67, 0.47),
        section(-0.22, SOL, 0.43, 0.64, 0.45),
        section(0.15, SOL, 0.38, 0.63, 0.45),
        section(0.52, SOL, 0.20, 0.66, 0.58),
        section(0.92, SOL, 0.12, 0.70, 0.60, None, 0.0, 0.52),
        section(1.25, SOL, 0.08, 0.72, 0.58, None, 0.0, 0.42),
        section(1.48, SOL + 0.04, 0.02, 0.57, 0.48),
        section(NEZ, SOL + 0.10, -0.04, 0.46, 0.38),
    ]
    p = _corps(s, ARGENT, s[3:8], SOL + 0.52)
    p += _bas_de_caisse(0.68, SOL + 0.04)
    p += aileron(-1.50, 0.40, 0.64, 0.18, 0.045, 0.08, 0.17)
    p += _phares(NEZ - 0.02, 'rond', 0.40, 0.00, PHARE, 0.115)
    p += _phares(NEZ - 0.03, 'bloc', 0.40, -0.17, ORANGE_F)          # clignotants, dessous
    p += _phares(POUPE + 0.05, 'rond', 0.42, 0.045, FEU, 0.095)      # feux ronds
    p.append((NOIR, *plaque((-0.50, 0.50), (SOL + 0.02, SOL + 0.11), (POUPE, POUPE + 0.05))))
    p += _sorties(POUPE + 0.01, 0.17)
    return p


# --------------------------------------------------------------- 3. la Supra
def supra():
    """Supra orange : fastback, le pavillon file jusqu'a la malle, et l'aile de drag
    la plus haute des cinq. Optiques en FENTE, feux arriere en bandeau."""
    s = [
        section(POUPE, SOL + 0.02, 0.14, 0.60, 0.52),
        section(-1.62, SOL, 0.24, 0.71, 0.60, None, 0.0, 0.50),
        section(-1.25, SOL, 0.34, 0.74, 0.56, None, 0.0, 0.42),
        section(-0.88, SOL, 0.42, 0.68, 0.48, None, 0.0, 0.52),
        section(-0.45, SOL, 0.45, 0.66, 0.44),
        section(-0.05, SOL, 0.44, 0.65, 0.43),
        section(0.38, SOL, 0.32, 0.65, 0.50),
        section(0.75, SOL, 0.18, 0.67, 0.58),
        section(1.10, SOL, 0.12, 0.70, 0.58, None, 0.0, 0.52),
        section(1.40, SOL, 0.06, 0.72, 0.52, None, 0.0, 0.42),
        section(NEZ, SOL + 0.06, -0.02, 0.51, 0.42),
    ]
    p = _corps(s, ORANGE, s[2:7], SOL + 0.54)
    p += _bas_de_caisse(0.68, SOL + 0.04)
    p += aileron(-1.42, 0.58, 0.68, 0.20, 0.055, 0.10, 0.34)
    p.append((NOIR, *plaque((-0.66, 0.66), (0.58, 0.636), (-1.62, -1.22))))   # l'aile, noire
    # LES GRAPHISMES : deux bandes noires qui remontent du bas de caisse vers la hanche
    # arriere. C'est ce qu'on voit de la Supra du film, et ca la separe de la Senna.
    for c in (-1, 1):
        p.append((NOIR, *plaque((min(c * 0.705, c * 0.715), max(c * 0.705, c * 0.715)),
                                (-0.20, -0.02), (-1.20, 0.45))))
        p.append((NOIR, *plaque((min(c * 0.70, c * 0.71), max(c * 0.70, c * 0.71)),
                                (-0.05, 0.10), (-1.55, -1.15))))
    p += _phares(NEZ - 0.02, 'fente', 0.30, 0.01)
    p.append((NOIR, *plaque((-0.52, 0.52), (SOL + 0.015, SOL + 0.10), (NEZ - 0.06, NEZ))))
    p.append((FEU, *plaque((-0.52, 0.52), (0.04, 0.125), (POUPE + 0.01, POUPE + 0.05))))
    p.append((NOIR, *plaque((-0.30, 0.30), (SOL + 0.02, SOL + 0.12), (POUPE, POUPE + 0.05))))
    p += _sorties(POUPE + 0.01, 0.13)
    return p


# --------------------------------------------------------------- 4. la M3 GTR
def m3():
    """M3 GTR : bleu nuit et bandes blanches. Tout est DROIT — montants verticaux,
    malle a plat, epaules carrees. Doubles optiques rondes, feux en bloc."""
    s = [
        section(POUPE, SOL + 0.02, 0.22, 0.64, 0.62),
        section(-1.64, SOL, 0.26, 0.71, 0.67, None, 0.0, 0.50),
        section(-1.38, SOL, 0.28, 0.75, 0.66, None, 0.0, 0.42),
        section(-1.18, SOL, 0.48, 0.71, 0.58, None, 0.0, 0.52),     # la lunette monte d'un coup
        section(-0.85, SOL, 0.52, 0.68, 0.56),
        section(-0.35, SOL, 0.52, 0.67, 0.55),
        section(0.18, SOL, 0.50, 0.66, 0.54),
        section(0.45, SOL, 0.24, 0.67, 0.62),      # ... et le capot repart a plat
        section(0.90, SOL, 0.20, 0.70, 0.64, None, 0.0, 0.52),
        section(1.30, SOL, 0.16, 0.73, 0.60, None, 0.0, 0.42),
        section(NEZ, SOL + 0.02, 0.08, 0.58, 0.52),
    ]
    p = _corps(s, BLEU, s[3:7], SOL + 0.62)
    p += _bas_de_caisse(0.69, SOL + 0.04)
    # LES BANDES, c'est la M3 GTR : une large sur le capot et le toit, deux au flanc.
    p.append((BLANC, *plaque((-0.26, 0.26), (0.205, 0.215), (0.46, NEZ - 0.06))))
    p.append((BLANC, *plaque((-0.26, 0.26), (0.525, 0.535), (-1.10, 0.18))))
    for c in (-1, 1):
        p.append((BLANC, *plaque((min(c * 0.695, c * 0.70), max(c * 0.695, c * 0.70)),
                                 (-0.12, -0.03), (-1.30, 0.90))))
    p += aileron(-1.48, 0.42, 0.66, 0.16, 0.05, 0.09, 0.14)
    p.append((BLANC, *plaque((-0.64, 0.64), (0.42, 0.472), (-1.62, -1.34))))
    p += _phares(NEZ - 0.02, 'double', 0.38, 0.015, PHARE, 0.105)
    p.append((NOIR, *plaque((-0.22, 0.22), (-0.02, 0.07), (NEZ - 0.05, NEZ))))   # la calandre
    p += _phares(POUPE + 0.05, 'bloc', 0.42, 0.14, FEU)
    p.append((NOIR, *plaque((-0.56, 0.56), (SOL + 0.02, SOL + 0.13), (POUPE, POUPE + 0.05))))
    p += _sorties(POUPE + 0.01, 0.20)
    return p


# ----------------------------------------------------------------- 5. l'Evo
def evo():
    """Evo rouge : trois volumes NETS, la seule dont le coffre se detache du pavillon,
    et l'aile perchee sur deux montants droits. Optiques en COIN, ecope de capot."""
    s = [
        section(POUPE, SOL + 0.02, 0.28, 0.62, 0.60),
        section(-1.66, SOL, 0.32, 0.70, 0.65, None, 0.0, 0.50),
        section(-1.44, SOL, 0.33, 0.74, 0.66, None, 0.0, 0.42),     # malle, bien horizontale
        section(-1.26, SOL, 0.52, 0.70, 0.56, None, 0.0, 0.52),     # montant arriere, presque droit
        section(-0.95, SOL, 0.56, 0.66, 0.54),
        section(-0.40, SOL, 0.56, 0.66, 0.54),
        section(0.18, SOL, 0.54, 0.66, 0.54),
        section(0.44, SOL, 0.28, 0.67, 0.62),      # capot, plus haut que les autres
        section(0.90, SOL, 0.26, 0.70, 0.64, None, 0.0, 0.52),
        section(1.30, SOL, 0.22, 0.73, 0.60, None, 0.0, 0.42),
        section(NEZ, SOL + 0.02, 0.14, 0.56, 0.50),
    ]
    p = _corps(s, ROUGE, s[3:7], SOL + 0.66)
    p += _bas_de_caisse(0.68, SOL + 0.04)
    p.append((NOIR, *plaque((-0.21, 0.21), (0.26, 0.295), (0.62, 1.00))))        # ecope
    p += aileron(-1.38, 0.66, 0.62, 0.16, 0.05, 0.08, 0.32)
    p.append((NOIR, *plaque((-0.60, 0.60), (0.66, 0.712), (-1.54, -1.22))))      # l'aile, noire
    p += _phares(NEZ - 0.02, 'coin', 0.36, 0.045)
    p.append((NOIR, *plaque((-0.50, 0.50), (SOL + 0.015, SOL + 0.12), (NEZ - 0.06, NEZ))))
    p += _phares(POUPE + 0.05, 'rond', 0.40, 0.20, FEU, 0.085)
    p.append((NOIR, *plaque((-0.54, 0.54), (SOL + 0.02, SOL + 0.14), (POUPE, POUPE + 0.05))))
    p += _sorties(POUPE + 0.01, 0.15)
    return p


# ------------------------------------------------- 2. la Senna, si elle est la
#
# UNE VOITURE MODELEE PAR QUELQU'UN D'AUTRE ne se dessine pas : elle arrive en `.blend`
# (celui d'Antoine faisait 140 Mo et 494 000 polygones), passe par `bin/poly-blend.py`
# qui la decime, l'oriente et l'exporte, et se pose ici. Le fichier vit avec les
# DONNEES (`poly-mods/sources/`), pas dans le depot : c'est un modele tiers de 580 ko.
#
# S'il n'est pas la — autre machine, dossier efface — on retombe sur la 911 dessinee.
# Une cartouche qui ouvre un cadre vide est pire qu'une cartouche absente, et c'est
# vrai aussi d'une voiture.
SENNA = os.path.expanduser('~/.claude/phone_director/poly-mods/sources/senna.glb')

# Les couleurs de SES materiaux : l'exporteur en rend plusieurs sans `baseColorFactor`
# — ils sortiraient blancs, et c'est justement la peinture principale (`BodyPaint`).
SENNA_COULEURS = {
    'BodyPaint': {'couleur': (0.93, 0.33, 0.02), 'metal': 0.25, 'rugueux': 0.28},
    'OrangeBody': {'couleur': (0.93, 0.33, 0.02), 'metal': 0.25, 'rugueux': 0.28},
    'Top': {'couleur': (0.93, 0.33, 0.02), 'metal': 0.25, 'rugueux': 0.28},
    'Glass': {'couleur': (0.035, 0.045, 0.07), 'metal': 0.1, 'rugueux': 0.12},
    'Windows': {'couleur': (0.035, 0.045, 0.07), 'metal': 0.1, 'rugueux': 0.12},
    'Translucent': {'couleur': (0.06, 0.07, 0.09), 'metal': 0.1, 'rugueux': 0.2},
    'Headlight': {'couleur': (0.95, 0.95, 0.9), 'rugueux': 0.1, 'lumiere': (1.0, 0.94, 0.78)},
    'Shining': {'couleur': (0.9, 0.9, 0.92), 'metal': 1.0, 'rugueux': 0.15},
    'Baclight': {'couleur': (0.75, 0.06, 0.05), 'rugueux': 0.3, 'lumiere': (0.85, 0.05, 0.04)},
    'BackLighs': {'couleur': (0.5, 0.04, 0.03), 'rugueux': 0.3, 'lumiere': (0.6, 0.04, 0.03)},
    'Red Light': {'couleur': (0.75, 0.06, 0.05), 'rugueux': 0.3, 'lumiere': (0.85, 0.05, 0.04)},
    'Grey': {'couleur': (0.26, 0.27, 0.30)},
    'GreyBlack': {'couleur': (0.05, 0.05, 0.06)},
    'Crbon': {'couleur': (0.07, 0.07, 0.08), 'metal': 0.2, 'rugueux': 0.35},
    'BlackMetallic': {'couleur': (0.05, 0.05, 0.06), 'metal': 0.6, 'rugueux': 0.3},
    'Metallic': {'couleur': (0.35, 0.36, 0.40), 'metal': 1.0, 'rugueux': 0.25},
    'Interior': {'couleur': (0.08, 0.08, 0.09)},
    'Seat': {'couleur': (0.09, 0.09, 0.10)},
    'Seat lining': {'couleur': (0.12, 0.12, 0.13)},
    'Dashboard': {'couleur': (0.07, 0.07, 0.08)},
    'screen': {'couleur': (0.12, 0.14, 0.18)},
    'Back Plate': {'couleur': (0.80, 0.80, 0.82)},
    'Material': {'couleur': (0.20, 0.20, 0.22)},
    'Material.001': {'couleur': (0.20, 0.20, 0.22)},
}

# LA F1 APPORTE SES PROPRES ROUES (elles sont dans son maillage) : celles du jeu sont
# donc enterrees (`roues: 0`). Et sa livree est CUITE depuis sa texture (`cuire`), le
# jeu n'affichant que la couleur de base d'un materiau — texturee, elle arrivait toute
# blanche.
F1_MODELE = os.path.expanduser('~/.claude/phone_director/poly-mods/sources/f1.glb')

DEUX = ({'nom': 'Senna', 'glb': SENNA, 'couleurs': SENNA_COULEURS, 'roues': 0.26}
        if os.path.exists(SENNA) else {'nom': 'GT3', 'forme': gt3})
TROIS = ({'nom': 'Formula 1', 'glb': F1_MODELE, 'roues': 0, 'cuire': True}
         if os.path.exists(F1_MODELE) else {'nom': 'Supra', 'forme': supra})

# PAS DE VOITURE EN 1 : cette touche rend le JEU D'ORIGINE, sans aucun mod (voir
# `polySrc` dans `arcade.html`). La F1 dessinee qui l'occupait faisait de toute facon
# doublon avec celle d'Antoine, en 3.
VOITURES = {
    2: DEUX,
    3: TROIS,
    4: {'nom': 'M3 GTR', 'forme': m3},
    5: {'nom': 'Evo', 'forme': evo},
}
