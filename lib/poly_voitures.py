#!/usr/bin/env python3
"""Les cinq voitures du garage, dessinees par SECTIONS (voir `poly_forme`).

CE QUE LA CAMERA DU JEU VOIT — et c'est tout ce qui compte ici : elle est DERRIERE la
voiture et bas. Un long capot, un pare-brise incline, un museau travaille : invisibles.
Ce qui se lit de la, dans cet ordre : **la hauteur et la largeur de l'aileron**, la
largeur des hanches, la hauteur de la malle, la pente de la lunette, et la hauteur de
caisse. Les cinq silhouettes sont donc separees D'ABORD par la poupe, ensuite seulement
par le profil — la premiere version les distinguait par l'avant, et les quatre dernieres
se ressemblaient a l'ecran.

Repere : X largeur (±0,70 au plus large), Y hauteur (−0,34 au plancher), **Z+ AVANT**,
de −1,94 (poupe) a 1,65 (nez).
"""
from poly_forme import aileron, coque, plaque, section, vitrage

SOL = -0.34
# La caisse ne prend PAS toute la longueur permise (−1,94 a 1,65) : les roues sont
# enormes dans ce jeu, et une carrosserie qui va d'un bout a l'autre fait savonnette.
# On laisse donc depasser les roues devant et derriere — c'est ce qui fait le trapu.
NEZ, POUPE = 1.46, -1.78


def _feux(z, demi, bas, haut, ep=0.05):
    return ('BrakeLight', *plaque((-demi, demi), (bas, haut), (z - ep, z)))


def _sorties(z, demi=0.26):
    return ('Metal', *plaque((-demi, demi), (SOL + 0.02, SOL + 0.11), (z, z + 0.09)))


def _corps(sections, vit=None, vit_bas=None):
    """La coque, puis son vitrage. Deux pieces, deux materiaux : la carrosserie prend la
    couleur du joueur (`Main`), le vitrage reste sombre (`AirIntake`)."""
    p = [('Main', *coque(sections))]
    if vit:
        p.append(('AirIntake', *coque(vitrage(vit, 0.05, vit_bas or 0), False, False)))
    return p


# ----------------------------------------------------------------- 1. la F1
def f1():
    """Monoplace : une quille etroite, des pontons bas, deux ailes qui debordent. De
    dos, c'est la seule dont on voit le SOL sous la voiture — rien d'autre ne lui
    ressemble, et c'est pour ca qu'elle est en 1."""
    s = [
        section(POUPE, SOL + 0.04, -0.08, 0.17),
        section(-1.45, SOL + 0.02, 0.00, 0.22),
        section(-1.05, SOL, 0.04, 0.26),
        section(-0.65, SOL, 0.08, 0.28),
        section(-0.25, SOL, 0.12, 0.27, 0.20),
        section(0.15, SOL, 0.10, 0.25, 0.18),
        section(0.55, SOL, 0.00, 0.22, 0.16),
        section(0.95, SOL + 0.04, -0.06, 0.17, 0.12),
        section(1.25, SOL + 0.10, -0.10, 0.12, 0.08),
        section(NEZ, SOL + 0.16, -0.12, 0.07, 0.05),
    ]
    p = [('Main', *coque(s))]
    for c in (-1, 1):                       # pontons : la largeur d'une F1 vue de dos
        p.append(('Main', *plaque((c * 0.26, c * 0.64), (SOL, -0.02), (-0.70, 0.50))))
        p.append(('Main', *plaque((c * 0.30, c * 0.56), (-0.02, 0.10), (-0.55, 0.20))))
    p.append(('AirIntake', *plaque((-0.21, 0.21), (0.12, 0.23), (-0.40, 0.25))))   # cockpit
    p.append(('Main', *plaque((-0.15, 0.15), (0.12, 0.42), (-0.90, -0.50))))        # airbox
    p.append(('AirIntake', *plaque((-0.11, 0.11), (0.20, 0.40), (-0.92, -0.86))))   # son entree
    p += aileron(-1.68, 0.46, 0.66, 0.19, 0.05, 0.09, 0.34)
    p.append(('Main', *plaque((-0.80, 0.80), (SOL - 0.02, SOL + 0.06), (1.18, 1.44))))
    p.append(_feux(POUPE + 0.06, 0.09, -0.04, 0.04))
    return p


# ---------------------------------------------------------------- 2. la GT3
def gt3():
    """911 : LA PLUS BASSE des quatre routieres, hanches larges, et une lunette qui
    descend d'un trait jusqu'a la malle — pas de coffre qui se detache."""
    s = [
        section(POUPE, SOL + 0.02, 0.12, 0.58, 0.50),
        section(-1.55, SOL, 0.20, 0.68, 0.60),
        section(-1.25, SOL, 0.28, 0.71, 0.60),
        section(-0.95, SOL, 0.36, 0.70, 0.54),
        section(-0.60, SOL, 0.42, 0.67, 0.47),
        section(-0.25, SOL, 0.43, 0.64, 0.45),
        section(0.10, SOL, 0.38, 0.63, 0.45),
        section(0.45, SOL, 0.20, 0.66, 0.58),
        section(0.80, SOL, 0.12, 0.68, 0.60),
        section(1.10, SOL, 0.08, 0.64, 0.56),
        section(1.30, SOL + 0.04, 0.02, 0.56, 0.48),
        section(NEZ, SOL + 0.10, -0.04, 0.45, 0.38),
    ]
    p = _corps(s, s[3:8], SOL + 0.52)
    p += aileron(-1.48, 0.40, 0.64, 0.18, 0.045, 0.08, 0.17)
    p.append(_feux(POUPE + 0.04, 0.52, 0.02, 0.11))
    p.append(_sorties(POUPE + 0.02, 0.30))
    return p


# --------------------------------------------------------------- 3. la Supra
def supra():
    """Fastback : le pavillon ne s'arrete jamais, il file jusqu'a la malle. De dos, la
    plus haute des ailes (celle de drag) et la lunette la plus couchee."""
    s = [
        section(POUPE, SOL + 0.02, 0.14, 0.60, 0.52),
        section(-1.55, SOL, 0.24, 0.69, 0.60),
        section(-1.20, SOL, 0.34, 0.70, 0.56),
        section(-0.85, SOL, 0.42, 0.68, 0.48),
        section(-0.45, SOL, 0.45, 0.66, 0.44),
        section(-0.05, SOL, 0.44, 0.65, 0.43),
        section(0.35, SOL, 0.32, 0.65, 0.50),
        section(0.70, SOL, 0.18, 0.67, 0.58),
        section(1.05, SOL, 0.12, 0.67, 0.58),
        section(1.30, SOL, 0.06, 0.61, 0.52),
        section(NEZ, SOL + 0.06, -0.02, 0.50, 0.42),
    ]
    p = _corps(s, s[2:7], SOL + 0.54)
    p += aileron(-1.38, 0.58, 0.68, 0.20, 0.055, 0.10, 0.34)
    p.append(_feux(POUPE + 0.04, 0.56, 0.04, 0.13))
    p.append(_sorties(POUPE + 0.02, 0.22))
    return p


# --------------------------------------------------------------- 4. la M3 GTR
def m3():
    """Coupe allemand : tout est DROIT. Montants presque verticaux, malle a plat,
    epaules carrees. De dos, la plus rectangulaire des cinq."""
    s = [
        section(POUPE, SOL + 0.02, 0.22, 0.64, 0.62),
        section(-1.58, SOL, 0.26, 0.69, 0.67),
        section(-1.35, SOL, 0.28, 0.70, 0.66),
        section(-1.18, SOL, 0.48, 0.69, 0.58),     # la lunette monte d'un coup
        section(-0.85, SOL, 0.52, 0.68, 0.56),
        section(-0.35, SOL, 0.52, 0.67, 0.55),
        section(0.15, SOL, 0.50, 0.66, 0.54),
        section(0.42, SOL, 0.24, 0.67, 0.62),      # ... et le capot repart a plat
        section(0.85, SOL, 0.20, 0.68, 0.64),
        section(1.20, SOL, 0.16, 0.65, 0.60),
        section(NEZ, SOL + 0.02, 0.08, 0.57, 0.52),
    ]
    p = _corps(s, s[3:7], SOL + 0.62)
    p += aileron(-1.50, 0.42, 0.66, 0.16, 0.05, 0.09, 0.14)
    p.append(_feux(POUPE + 0.04, 0.58, 0.08, 0.19))
    p.append(_sorties(POUPE + 0.02, 0.28))
    return p


# ----------------------------------------------------------------- 5. l'Evo
def evo():
    """Berline : trois volumes NETS, et la seule des cinq dont le coffre se detache du
    pavillon. L'aile est posee tres haut, sur deux montants droits."""
    s = [
        section(POUPE, SOL + 0.02, 0.28, 0.62, 0.60),
        section(-1.60, SOL, 0.32, 0.67, 0.65),
        section(-1.42, SOL, 0.33, 0.68, 0.66),     # malle, bien horizontale
        section(-1.25, SOL, 0.52, 0.67, 0.56),     # montant arriere, presque droit
        section(-0.95, SOL, 0.56, 0.66, 0.54),
        section(-0.40, SOL, 0.56, 0.66, 0.54),
        section(0.15, SOL, 0.54, 0.66, 0.54),
        section(0.40, SOL, 0.28, 0.67, 0.62),      # capot, plus haut que les autres
        section(0.85, SOL, 0.26, 0.68, 0.64),
        section(1.20, SOL, 0.22, 0.64, 0.60),
        section(NEZ, SOL + 0.02, 0.14, 0.55, 0.50),
    ]
    p = _corps(s, s[3:7], SOL + 0.66)
    p.append(('AirIntake', *plaque((-0.20, 0.20), (0.26, 0.31), (0.62, 0.98))))   # ecope
    p += aileron(-1.44, 0.66, 0.62, 0.16, 0.05, 0.08, 0.30)
    p.append(_feux(POUPE + 0.04, 0.56, 0.14, 0.25))
    p.append(_sorties(POUPE + 0.02, 0.24))
    return p


VOITURES = {
    1: {'nom': 'F1', 'forme': f1},
    2: {'nom': 'GT3', 'forme': gt3},
    3: {'nom': 'Supra', 'forme': supra},
    4: {'nom': 'M3 GTR', 'forme': m3},
    5: {'nom': 'Evo', 'forme': evo},
}
