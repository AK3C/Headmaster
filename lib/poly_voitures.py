#!/usr/bin/env python3
"""Les cinq carrosseries du garage — en boites, et volontairement grossieres.

REPERE, mesure sur le modele d'origine (voir `poly_carrosserie`) :
**Z+ = l'AVANT**, Z− = l'arriere (les feux de stop y sont, a z ≈ −1,86), X la largeur
(±0,70), Y la hauteur (−0,34 au plancher, 0,38 au pavillon d'origine).

CE QUI REND UNE VOITURE RECONNAISSABLE EN DIX POLYGONES, ce n'est pas le detail, c'est
**la silhouette** : ou commence le pavillon, combien de capot devant, quelle hauteur de
coffre, quel aileron. Une F1 et une berline n'ont pas les memes proportions — c'est tout
ce qu'on dessine ici. On reste sous ~0,62 de haut : plus haut, la voiture traverse les
decors bas du jeu.
"""
from poly_carrosserie import boite

BAS = -0.34          # le plancher, impose par le modele d'origine
AV, AR = 1.65, -1.94  # avant, arriere


def _aileron(z, haut, demi_large, epaisseur=0.05, support=0.09):
    """Un aileron = une plaque et ses deux montants. Trois boites, et ca se lit."""
    p = [('Main', *boite((-demi_large, demi_large), (haut, haut + epaisseur), (z - 0.16, z + 0.16)))]
    for cote in (-1, 1):
        x0 = cote * (demi_large - support - 0.08)
        p.append(('Main', *boite((min(x0, x0 + support), max(x0, x0 + support)),
                                 (haut - 0.22, haut), (z - 0.05, z + 0.05))))
    return p


def f1():
    """Monoplace : etroite, un museau qui plonge, deux ailerons qui debordent."""
    p = []
    p += [('Main', *boite((-0.26, 0.26), (BAS, 0.02), (AR + 0.1, AV - 0.35),
                          {'avant_haut': 0.04, 'avant_large': 0.12}))]          # coque
    p += [('Main', *boite((-0.17, 0.17), (BAS + 0.02, -0.06), (AV - 0.45, AV),
                          {'avant_large': 0.09, 'avant_haut': 0.03}))]          # museau
    p += [('AirIntake', *boite((-0.20, 0.20), (0.02, 0.17), (-0.50, 0.25),
                               {'arriere_large': 0.06, 'avant_haut': 0.07}))]   # cockpit
    p += [('Main', *boite((-0.13, 0.13), (0.02, 0.30), (AR + 0.45, AR + 0.85),
                          {'avant_haut': 0.14}))]                               # airbox
    p += _aileron(AR + 0.12, 0.30, 0.62, 0.05, 0.10)                            # aileron arriere
    p += [('Main', *boite((-0.72, 0.72), (BAS - 0.02, BAS + 0.04), (AV - 0.18, AV + 0.05)))]
    p += [('BrakeLight', *boite((-0.10, 0.10), (-0.02, 0.06), (AR + 0.05, AR + 0.09)))]
    return p


def gt3():
    """911 : capot court qui plonge, pavillon pousse en arriere, cul qui retombe."""
    p = []
    p += [('Main', *boite((-0.68, 0.68), (BAS, 0.06), (AR + 0.05, AV),
                          {'avant_haut': 0.10, 'avant_large': 0.10,
                           'arriere_large': 0.06, 'arriere_haut': 0.04}))]      # caisse
    p += [('AirIntake', *boite((-0.58, 0.58), (0.06, 0.34), (-0.95, 0.55),
                               {'avant_haut': 0.12, 'avant_large': 0.12,
                                'arriere_large': 0.10, 'arriere_haut': 0.05}))]  # habitacle
    p += [('Main', *boite((-0.62, 0.62), (0.06, 0.20), (AR + 0.10, -0.85),
                          {'arriere_haut': 0.07, 'arriere_large': 0.08}))]       # capot moteur
    p += _aileron(AR + 0.30, 0.26, 0.60, 0.05, 0.08)
    p += [('BrakeLight', *boite((-0.52, 0.52), (-0.06, 0.04), (AR + 0.02, AR + 0.07)))]
    p += [('Metal', *boite((-0.30, 0.30), (BAS, BAS + 0.05), (AR, AR + 0.10)))]  # sorties
    return p


def supra():
    """Supra : long capot bas, bulle qui file vers l'arriere, aileron de drag."""
    p = []
    p += [('Main', *boite((-0.68, 0.68), (BAS, 0.04), (AR + 0.05, AV),
                          {'avant_haut': 0.09, 'avant_large': 0.09, 'arriere_haut': 0.02}))]
    p += [('Main', *boite((-0.64, 0.64), (0.04, 0.14), (0.15, AV - 0.05),
                          {'avant_haut': 0.07, 'avant_large': 0.10}))]           # capot long
    p += [('AirIntake', *boite((-0.56, 0.56), (0.04, 0.32), (-1.15, 0.30),
                               {'avant_haut': 0.16, 'avant_large': 0.10,
                                'arriere_haut': 0.14, 'arriere_large': 0.12}))]  # bulle
    p += [('Main', *boite((-0.66, 0.66), (0.04, 0.12), (AR + 0.08, -1.05),
                          {'arriere_haut': 0.05}))]                              # malle
    p += _aileron(AR + 0.42, 0.40, 0.66, 0.06, 0.10)                             # gros aileron
    p += [('BrakeLight', *boite((-0.56, 0.56), (-0.04, 0.06), (AR + 0.02, AR + 0.08)))]
    return p


def m3():
    """M3 GTR : coupe carre, epaules droites, aileron plat."""
    p = []
    p += [('Main', *boite((-0.69, 0.69), (BAS, 0.08), (AR + 0.04, AV),
                          {'avant_haut': 0.06, 'avant_large': 0.07, 'arriere_large': 0.05}))]
    p += [('Main', *boite((-0.66, 0.66), (0.08, 0.15), (0.35, AV - 0.08),
                          {'avant_haut': 0.04, 'avant_large': 0.08}))]           # capot plat
    p += [('AirIntake', *boite((-0.60, 0.60), (0.08, 0.33), (-0.85, 0.42),
                               {'avant_haut': 0.09, 'avant_large': 0.08,
                                'arriere_haut': 0.07, 'arriere_large': 0.08}))]  # habitacle
    p += [('Main', *boite((-0.67, 0.67), (0.08, 0.17), (AR + 0.06, -0.80)))]     # coffre
    p += _aileron(AR + 0.26, 0.30, 0.62, 0.05, 0.09)
    p += [('BrakeLight', *boite((-0.58, 0.58), (-0.02, 0.08), (AR + 0.01, AR + 0.07)))]
    return p


def evo():
    """Evo : trois volumes nets — capot, cabine droite, coffre court — et l'aile haute."""
    p = []
    p += [('Main', *boite((-0.68, 0.68), (BAS, 0.10), (AR + 0.04, AV),
                          {'avant_haut': 0.05, 'avant_large': 0.06}))]
    p += [('Main', *boite((-0.64, 0.64), (0.10, 0.16), (0.55, AV - 0.06),
                          {'avant_haut': 0.03, 'avant_large': 0.07}))]           # capot
    p += [('AirIntake', *boite((-0.60, 0.60), (0.10, 0.36), (-0.70, 0.60),
                               {'avant_haut': 0.08, 'avant_large': 0.07,
                                'arriere_haut': 0.08, 'arriere_large': 0.07}))]  # cabine
    p += [('Main', *boite((-0.66, 0.66), (0.10, 0.22), (AR + 0.05, -0.62)))]     # coffre
    p += [('AirIntake', *boite((-0.22, 0.22), (0.16, 0.21), (0.95, 1.25)))]      # ecope de capot
    p += _aileron(AR + 0.30, 0.44, 0.64, 0.06, 0.08)                             # aile haute
    p += [('BrakeLight', *boite((-0.60, 0.60), (0.02, 0.12), (AR + 0.01, AR + 0.06)))]
    return p


VOITURES = {
    1: {'nom': 'F1', 'forme': f1},
    2: {'nom': 'GT3', 'forme': gt3},
    3: {'nom': 'Supra', 'forme': supra},
    4: {'nom': 'M3 GTR', 'forme': m3},
    5: {'nom': 'Evo', 'forme': evo},
}
