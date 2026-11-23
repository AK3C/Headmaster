#!/usr/bin/env python3
"""Une carrosserie par SECTIONS — la methode qui remplace les boites.

POURQUOI ON A CHANGE : la premiere version empilait des boites biseautees, et les cinq
voitures se ressemblaient. Antoine : « les voitures 2, 3, 4, 5 sont exactement les
memes ». Elles ne l'etaient pas — mais ce qui les distinguait (longueur de capot,
hauteur de pavillon) ne se voit PAS depuis la camera du jeu, qui est derriere et bas.
Ce qu'on voit de la, c'est la POUPE : largeur des hanches, hauteur de malle, pente de
lunette, aileron. Une silhouette se dessine donc de profil ET se verifie de dos.

LE PRINCIPE : on pose des sections transversales le long de Z (l'axe de la voiture), et
on les relie. Chaque section est un hexagone — deux points en bas, deux au milieu (les
plus larges, c'est la ligne de caisse), deux en haut — ce qui donne un galbe sans
arrondi : les flancs se pincent vers le toit comme sur une vraie voiture, et le facettage
reste franc. Douze a seize sections par voiture, soit cinq fois les boites d'avant.

LE REPERE, mesure sur le modele du jeu : X la largeur (±0,70 au plus large), Y la
hauteur (−0,34 au plancher), **Z+ vers l'AVANT**, de −1,94 (poupe) a 1,65 (nez).
"""


def section(z, bas, haut, large, large_haut=None, taille=None, dx=0.0, bas_large=None):
    """Une tranche : `bas`/`haut` en Y, `large` la demi-largeur a la ligne de caisse.

    `taille` est la hauteur de la ligne de caisse — le point le plus large du flanc.
    Par defaut aux deux tiers : au-dessous le bas de caisse rentre, au-dessus le
    pavillon se pince. C'est ce rapport qui fait qu'une voiture n'est pas une brique.
    """
    lh = large if large_haut is None else large_haut
    y = bas + (haut - bas) * (0.62 if taille is None else taille)
    # LE BAS RENTRE, et c'est reglable : aux essieux il faut le CREUSER pour laisser
    # passer la roue. Celles de ce jeu sont enormes — rayon 0,33 pour une caisse de 0,72
    # de haut, centre a x = ±0,58 : elles occupent toute la hauteur du flanc et en
    # sortent. Une carrosserie qui ne se creuse pas les traverse, et l'on voit un pneu
    # sortir du milieu d'une portiere.
    lb = large * 0.82 if bas_large is None else bas_large
    return {'z': z, 'bas': bas, 'haut': haut, 'y': y, 'l': large, 'lh': lh, 'lb': lb, 'dx': dx}


def _points(s):
    """Six points, dans l'ordre : bas-gauche, bas-droite, caisse-droite, haut-droite,
    haut-gauche, caisse-gauche. L'ordre compte — c'est lui qui donne des faces dans le
    bon sens, et une face a l'envers disparait (le jeu n'affiche pas le dos des faces)."""
    d = s['dx']
    return [
        (d - s['lb'], s['bas'], s['z']), (d + s['lb'], s['bas'], s['z']),
        (d + s['l'], s['y'], s['z']), (d + s['lh'], s['haut'], s['z']),
        (d - s['lh'], s['haut'], s['z']), (d - s['l'], s['y'], s['z']),
    ]


def coque(sections, capot_avant=True, capot_arriere=True):
    """Relie les sections : une bande de quads par arete, plus les deux bouchons."""
    anneaux = [_points(s) for s in sections]
    sommets, faces = [], []
    for a in anneaux:
        sommets.extend(a)
    for i in range(len(anneaux) - 1):
        b0, b1 = i * 6, (i + 1) * 6
        for k in range(6):
            k2 = (k + 1) % 6
            faces.append((b0 + k, b0 + k2, b1 + k2, b1 + k))
    if capot_arriere:
        faces.append((0, 5, 4, 3))
        faces.append((0, 3, 2, 1))
    if capot_avant:
        d = (len(anneaux) - 1) * 6
        faces.append((d + 3, d + 4, d + 5, d + 0))
        faces.append((d + 1, d + 2, d + 3, d + 0))
    return sommets, faces


def plaque(x, y, z):
    """Une plaque pleine — aileron, splitter, bandeau de feux. Les memes six faces
    qu'une boite, mais ecrite ici pour que les voitures ne dependent que de ce module."""
    (x0, x1), (y0, y1), (z0, z1) = x, y, z
    s = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
         (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    f = [(0, 1, 2, 3), (5, 4, 7, 6), (4, 0, 3, 7), (1, 5, 6, 2), (3, 2, 6, 7), (4, 5, 1, 0)]
    return s, f


def aileron(z, haut, demi, corde=0.17, ep=0.045, pied=0.075, montants=0.20):
    """Une aile et ses deux montants. Trois pieces, et c'est ce qu'on lit en premier
    de dos — la hauteur et la largeur de l'aileron disent la voiture avant sa forme."""
    p = [('Main', *plaque((-demi, demi), (haut, haut + ep), (z - corde, z + corde)))]
    for c in (-1, 1):
        x = c * (demi - pied - 0.07)
        p.append(('Main', *plaque((min(x, x + pied), max(x, x + pied)),
                                  (haut - montants, haut + ep), (z - 0.04, z + 0.04))))
    return p


def vitrage(sections, retrait=0.055, bas=0.0):
    """Le bandeau vitre : les memes sections, rentrees et coupees sous le pavillon.
    Un vitrage qui affleure la carrosserie disparait ; il faut qu'il RENTRE."""
    out = []
    for s in sections:
        h = s['haut'] - 0.012
        b = max(s['bas'], bas if bas else s['y'] + (h - s['y']) * 0.15)
        if h - b < 0.03:
            continue
        out.append({'z': s['z'], 'bas': b, 'haut': h, 'y': b + (h - b) * 0.5,
                    'l': s['l'] - retrait, 'lh': s['lh'] - retrait,
                    'lb': s['lb'] - retrait, 'dx': s['dx']})
    return out


def disque(x, y, z, rayon, cotes=8, epaisseur=0.05, vertical=True):
    """Un cylindre court, oriente vers l'AVANT : phare rond, feu, sortie d'echappement.

    `cotes` a 8 suffit — on est a trois metres de la camera du jeu, et un cercle a
    seize cotes ne coute pas moins cher a lire, il coute juste plus de triangles.
    """
    s, f = [], []
    for i in range(cotes):
        a = (i + 0.5) / cotes * 6.283185307
        dy = rayon * (0.9 if vertical else 1.0)
        s.append((x + rayon * __import__('math').cos(a), y + dy * __import__('math').sin(a), z))
        s.append((x + rayon * __import__('math').cos(a), y + dy * __import__('math').sin(a), z - epaisseur))
    for i in range(cotes):
        j = (i + 1) % cotes
        f.append((i * 2, j * 2, j * 2 + 1, i * 2 + 1))
    f.append(tuple(i * 2 for i in range(cotes)))
    f.append(tuple(i * 2 + 1 for i in range(cotes))[::-1])
    return s, f


def aile(z, demi_z, large, haut, bas, saillie=0.05):
    """Un bourrelet d'aile au-dessus d'une roue — c'est ce qui fait qu'une carrosserie
    a des HANCHES et pas des flancs plats. Pose de chaque cote, en deux morceaux."""
    out = []
    for c in (-1, 1):
        x0, x1 = c * large, c * (large + saillie)
        out.append(plaque((min(x0, x1), max(x0, x1)), (bas, haut), (z - demi_z, z + demi_z)))
    return out


def jupe(z0, z1, large, haut, bas, saillie=0.03):
    """Le bas de caisse entre les deux roues. Mince, mais c'est lui qui pose la voiture
    au sol : sans jupe, on voit le vide sous la carrosserie et elle a l'air perchee."""
    out = []
    for c in (-1, 1):
        x0, x1 = c * (large - saillie), c * (large + saillie)
        out.append(plaque((min(x0, x1), max(x0, x1)), (bas, haut), (z0, z1)))
    return out
