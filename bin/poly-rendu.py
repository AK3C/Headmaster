#!/usr/bin/env python3
"""Rend les carrosseries en image, hors du jeu — pour les montrer avant de les poser.

    /home/ubuntu/.venv/bin/python bin/poly-rendu.py planche.png

POURQUOI PAS UNE CAPTURE DU JEU : on y voit la voiture de dos, petite, et sur une piste.
Pour JUGER une silhouette il faut la voir de trois quarts et de profil, grande, sur un
fond neutre — sinon on valide une forme qu'on n'a pas vue. Les captures du jeu restent
la preuve que ca tourne ; ceci sert a choisir.

Un rasteriseur de peintre, 60 lignes : on projette, on trie par profondeur, on remplit.
Pas de bibliotheque 3D — matplotlib trie mal les faces et sort des polygones qui se
chevauchent, ce qui donne des trous dans une carrosserie fermee.
"""
import math
import os
import sys

from PIL import Image, ImageDraw

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(RACINE, 'lib'))

from poly_carrosserie import PALETTE   # noqa: E402
from poly_voitures import VOITURES     # noqa: E402

# Les materiaux du JEU gardent une teinte neutre — c'est le joueur qui les peint.
# Les notres sont lus dans la palette, pour que le rendu montre la vraie livree.
TEINTE = {'Main': (196, 202, 212), 'AirIntake': (38, 44, 56),
          'Metal': (150, 156, 168), 'BrakeLight': (190, 46, 40)}


def couleur_de(mat):
    """Rend (couleur, emissif). Un phare ne doit PAS etre assombri par l'eclairage :
    il emet, il ne recoit pas — sinon la seule piece qu'on veut voir briller est celle
    qui noircit quand elle regarde ailleurs."""
    if mat in TEINTE:
        return TEINTE[mat], False
    d = PALETTE.get(mat)
    if not d:
        return (120, 124, 132), False
    c = tuple(min(255, int(v * 255)) for v in d['couleur'])
    if d.get('lumiere'):
        c = tuple(min(255, int((0.35 * a / 255 + 0.65 * b) * 255))
                  for a, b in zip(c, d['lumiere']))
        return c, True
    return c, False
FOND = (248, 249, 251)
LUM = (-0.42, 0.78, 0.46)      # la lumiere vient de face-haut-gauche


def roues():
    """Les quatre roues DU JEU, aux mesures relevees dans son `car.glb` : rayon 0,33,
    demi-largeur 0,17, essieux a z = +1,38 et −1,56, centres a x = ±0,58. Elles ne font
    pas partie de ce qu'on dessine — mais sans elles on ne voit ni la hauteur de caisse
    ni le porte-a-faux, c'est-a-dire l'essentiel."""
    out = []
    for z in (1.38, -1.56):
        for x in (0.58, -0.58):
            s, f = [], []
            for i in range(10):
                a = i / 10 * 2 * math.pi
                y, dz = -0.01 + 0.33 * math.sin(a), z + 0.33 * math.cos(a)
                s += [(x - 0.17, y, dz), (x + 0.17, y, dz)]
            for i in range(10):
                j = (i + 1) % 10
                f.append((i * 2, j * 2, j * 2 + 1, i * 2 + 1))
            # les flancs, sinon la roue est un ANNEAU : on voit a travers, et l'on
            # croit a un trou dans le modele alors que c'est le decor du rendu
            for k in (0, 1):
                f.append(tuple(i * 2 + k for i in range(10))[::1 if k else -1])
            out.append(('Pneu', s, f))
    return out


def projette(p, cam, cible, fov, taille):
    """Perspective a la main : repere camera, puis division par la profondeur."""
    ex, ey, ez = cam
    fx, fy, fz = (cible[0] - ex, cible[1] - ey, cible[2] - ez)
    n = math.sqrt(fx * fx + fy * fy + fz * fz)
    fx, fy, fz = fx / n, fy / n, fz / n
    # `droite` = avant x haut-du-monde, et `haut` = droite x avant. L'ordre des deux
    # produits vectoriels decide du sens : inverse, l'image sort en miroir ET a
    # l'envers — on croit a une erreur de modele alors que c'est la camera.
    rx, ry, rz = (-fz, 0.0, fx)
    n = math.sqrt(rx * rx + rz * rz) or 1
    rx, rz = rx / n, rz / n
    ux, uy, uz = (ry * fz - rz * fy, rz * fx - rx * fz, rx * fy - ry * fx)
    dx, dy, dz = (p[0] - ex, p[1] - ey, p[2] - ez)
    cx = dx * rx + dz * rz
    cy = dx * ux + dy * uy + dz * uz
    cz = dx * fx + dy * fy + dz * fz
    if cz < 0.05:
        cz = 0.05
    k = taille[1] / (2 * math.tan(fov / 2)) / cz
    return (taille[0] / 2 + cx * k, taille[1] / 2 - cy * k, cz)


def rends(pieces, cam, cible, taille=(560, 340), fov=0.62, legende=''):
    im = Image.new('RGB', taille, FOND)
    d = ImageDraw.Draw(im)
    # l'ombre portee, a plat : elle pose la voiture au sol, sinon elle flotte
    sol = [projette((x, -0.345, z), cam, cible, fov, taille)[:2]
           for x, z in ((-0.86, 1.5), (0.86, 1.5), (0.86, -1.9), (-0.86, -1.9))]
    d.polygon(sol, fill=(232, 234, 239))
    tris = []
    for mat, s, f in pieces:
        base, emet = couleur_de(mat)
        for face in f:
            pts = [s[i] for i in face]
            a, b, c = pts[0], pts[1], pts[2]
            u = (b[0] - a[0], b[1] - a[1], b[2] - a[2])
            v = (c[0] - a[0], c[1] - a[1], c[2] - a[2])
            nx = u[1] * v[2] - u[2] * v[1]
            ny = u[2] * v[0] - u[0] * v[2]
            nz = u[0] * v[1] - u[1] * v[0]
            ln = math.sqrt(nx * nx + ny * ny + nz * nz) or 1
            lam = max(0.0, (nx * LUM[0] + ny * LUM[1] + nz * LUM[2]) / ln)
            k = 1.0 if emet else 0.34 + 0.66 * lam
            coul = tuple(min(255, int(c0 * k)) for c0 in base)
            proj = [projette(p, cam, cible, fov, taille) for p in pts]
            tris.append((sum(p[2] for p in proj) / len(proj), [p[:2] for p in proj], coul))
    for _, pts, coul in sorted(tris, key=lambda t: -t[0]):
        d.polygon(pts, fill=coul, outline=tuple(int(c * 0.72) for c in coul))
    if legende:
        d.rectangle([0, taille[1] - 26, taille[0], taille[1]], fill=(24, 27, 33))
        d.text((12, taille[1] - 19), legende, fill=(228, 232, 240))
    return im


def main():
    dst = sys.argv[1] if len(sys.argv) > 1 else '/tmp/poly-planche.png'
    L, H = 560, 300
    lignes = []
    for n, v in sorted(VOITURES.items()):
        # UNE VOITURE MODELEE AILLEURS N'EST PAS DESSINEE ICI : elle arrive en `.glb`
        # (voir `poly-blend.py`), et cet outil ne sait rendre que ce qu'on ecrit en
        # pieces. On la saute en le DISANT — une ligne manquante dans une planche de
        # cinq se remarque, une ligne silencieuse se cherche.
        if not v.get('forme'):
            print('%d. %s : modele exterieur, a voir dans le jeu' % (n, v['nom']))
            continue
        pieces = v['forme']() + roues()
        # trois quarts ARRIERE : c'est de la que le jeu regarde, donc c'est de la qu'on
        # juge. Le profil, lui, dit la ligne — capot, pavillon, malle.
        trois_quarts = rends(pieces, (3.1, 1.35, -3.6), (0, 0.0, -0.15), (L, H), 0.60,
                             '%d · %s' % (n, v['nom']))
        profil = rends(pieces, (6.6, 0.45, 0.1), (0, 0.0, 0.0), (L, H), 0.60)
        ligne = Image.new('RGB', (L * 2, H), FOND)
        ligne.paste(trois_quarts, (0, 0))
        ligne.paste(profil, (L, 0))
        lignes.append(ligne)
    if not lignes:
        return print('aucune voiture dessinee a rendre')
    out = Image.new('RGB', (L * 2, H * len(lignes)), FOND)
    for i, l in enumerate(lignes):
        out.paste(l, (0, i * H))
    out.save(dst)
    print(dst, out.size)


main()
