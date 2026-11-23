#!/usr/bin/env python3
"""Fabrique une carrosserie PolyTrack — et elle seule.

ON NE REMPLACE QUE LE MESH `Body`. Les roues, la suspension, les echappements et
surtout le maillage `Collision` restent ceux du jeu : sa physique est deterministe et
il le verifie, une voiture qui ne roule plus pareil donne des temps qui ne valent rien.
Le reste du `.glb` est recopie tel quel, y compris ses noms, qui sont une interface.

LE REPERE DU JEU, mesure sur le modele d'origine : X la largeur (±0,70), Y la hauteur
(-0,34 a 0,38), Z la longueur (-1,94 a 1,65), **Z+ vers l'ARRIERE** (le mesh depasse
plus derriere que devant, et les feux de stop y sont). Une carrosserie qui sort de ces
bornes passe a travers le decor ou flotte au-dessus des roues.

LE STYLE EST VOULU GROSSIER : des boites biseautees, 4 a 7 par voiture, aretes franches
et pas un arrondi. C'est ce qui s'accorde au reste du jeu — un modele fin a cote de
blocs low-poly ne fait pas « plus joli », il fait piece rapportee.
"""
import json
import struct

# Les quatre materiaux du `Body` d'origine. `Main` prend la couleur choisie par le
# joueur dans le Garage du jeu ; les trois autres sont peints par lui aussi.
MATS = ['Main', 'AirIntake', 'Metal', 'BrakeLight']

# ET LES NOTRES, QUE LE JEU NE TOUCHE PAS. Il cherche ses materiaux PAR LEUR NOM pour y
# poser le `carStyle` du joueur : un materiau qu'il ne connait pas garde donc exactement
# la couleur qu'on lui donne. C'est la seule facon d'avoir une livree fidele — une Supra
# orange, une M3 bleu et blanc — plutot que cinq voitures de la meme teinte.
# `lumiere` rend la piece emissive : c'est ce qui allume un phare sans ajouter de lampe,
# et sans carte d'environnement c'est le SEUL moyen d'obtenir un blanc franc.
PALETTE = {}


def materiau(nom, couleur, metal=0.0, rugueux=0.45, lumiere=None):
    '''Declare un materiau a nous. Rend son nom, a passer comme les autres.'''
    PALETTE[nom] = {'couleur': list(couleur), 'metal': metal, 'rugueux': rugueux,
                    'lumiere': list(lumiere) if lumiere else None}
    return nom


def boite(x, y, z, biseau=None):
    """Une boite (x0,x1), (y0,y1), (z0,z1), avec un biseau par coin haut/bas.

    `biseau` resserre le dessus ou le dessous a chaque bout : c'est ce qui donne un
    capot plongeant ou un pavillon fuyant sans ajouter un seul sommet. Rendu en
    quads convertis en triangles, normales par FACE — le facettage est l'effet voulu.
    """
    (x0, x1), (y0, y1), (z0, z1) = x, y, z
    b = {'avant_haut': 0, 'arriere_haut': 0, 'avant_bas': 0, 'arriere_bas': 0,
         'avant_large': 0, 'arriere_large': 0}
    b.update(biseau or {})
    # 8 sommets : avant = z0, arriere = z1
    ax = x0 + b['avant_large'], x1 - b['avant_large']
    rx = x0 + b['arriere_large'], x1 - b['arriere_large']
    s = [
        (ax[0], y0 + b['avant_bas'], z0), (ax[1], y0 + b['avant_bas'], z0),
        (ax[1], y1 - b['avant_haut'], z0), (ax[0], y1 - b['avant_haut'], z0),
        (rx[0], y0 + b['arriere_bas'], z1), (rx[1], y0 + b['arriere_bas'], z1),
        (rx[1], y1 - b['arriere_haut'], z1), (rx[0], y1 - b['arriere_haut'], z1),
    ]
    faces = [(0, 1, 2, 3), (5, 4, 7, 6), (4, 0, 3, 7), (1, 5, 6, 2), (3, 2, 6, 7), (4, 5, 1, 0)]
    return s, faces


def triangles(sommets, faces):
    """Polygones → triangles, avec une normale par face (facettage franc).

    N'IMPORTE QUEL NOMBRE DE COTES, pas seulement quatre : les capuchons d'un phare
    rond ont huit ou dix sommets, et un decoupage qui n'accepte que les quads leve une
    exception au milieu d'une voiture — le fichier n'est alors jamais ecrit.
    Triangulation en eventail depuis le premier sommet : valable pour tout polygone
    CONVEXE, ce que sont toutes les faces d'ici.
    """
    pos, nor, idx = [], [], []
    for f in faces:
        pts = [sommets[i] for i in f]
        if len(pts) < 3:
            continue
        a, b, d = pts[0], pts[1], pts[-1]
        u = (b[0] - a[0], b[1] - a[1], b[2] - a[2])
        v = (d[0] - a[0], d[1] - a[1], d[2] - a[2])
        n = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
        lg = max(1e-9, (n[0] ** 2 + n[1] ** 2 + n[2] ** 2) ** 0.5)
        n = (n[0] / lg, n[1] / lg, n[2] / lg)
        base = len(pos)
        pos += pts
        nor += [n] * len(pts)
        for k in range(1, len(pts) - 1):
            idx += [base, base + k, base + k + 1]
    return pos, nor, idx


def assemble(pieces):
    """`pieces` = [(materiau, sommets, faces)] → un groupe par materiau."""
    par_mat = {}
    ordre = []
    for mat, s, f in pieces:
        if mat not in par_mat:
            par_mat[mat] = ([], [], [])
            ordre.append(mat)
        pos, nor, idx = triangles(s, f)
        P, N, I = par_mat[mat]
        dec = len(P)
        P += pos
        N += nor
        I += [i + dec for i in idx]
    return par_mat, ordre


def pose(src, dst, pieces):
    """Recopie le `.glb` d'origine en remplacant les primitives du mesh `Body`.

    Les donnees sont AJOUTEES a la fin du buffer existant (on ne rejoue pas le fichier
    entier), et chaque accessor porte ses `min`/`max` : sans eux, trois chargeurs sur
    quatre refusent le fichier, et celui du jeu affiche une voiture invisible.
    """
    d = open(src, 'rb').read()
    length = struct.unpack('<I', d[8:12])[0]
    off, ch = 12, []
    while off < length:
        clen, ctype = struct.unpack('<II', d[off:off + 8])
        ch.append(bytearray(d[off + 8:off + 8 + clen]))
        off += 8 + clen
    j = json.loads(ch[0].decode('utf8'))
    buf = bytearray(ch[1])

    def ajoute(donnees, cible):
        while len(buf) % 4:
            buf.append(0)
        debut = len(buf)
        buf.extend(donnees)
        j['bufferViews'].append({'buffer': 0, 'byteOffset': debut,
                                 'byteLength': len(donnees), 'target': cible})
        return len(j['bufferViews']) - 1

    par_mat, ordre = assemble(pieces)
    mat_id = {m['name']: i for i, m in enumerate(j['materials'])}
    # LES MATERIAUX QU'ON APPORTE SONT AJOUTES AU FICHIER. Le jeu ne connait que les
    # siens, cherches par leur nom : il ne touchera donc pas a ceux-la, et leur couleur
    # reste exactement celle qu'on a posee.
    for nom in ordre:
        if nom in mat_id:
            continue
        d = PALETTE.get(nom) or {'couleur': [0.6, 0.6, 0.62], 'metal': 0, 'rugueux': 0.5}
        m = {'name': nom, 'doubleSided': False,
             'pbrMetallicRoughness': {'baseColorFactor': list(d['couleur']) + [1],
                                      'metallicFactor': d.get('metal', 0),
                                      'roughnessFactor': d.get('rugueux', 0.5)}}
        if d.get('lumiere'):
            m['emissiveFactor'] = list(d['lumiere'])
        j['materials'].append(m)
        mat_id[nom] = len(j['materials']) - 1
    prims = []
    for mat in ordre:
        P, N, I = par_mat[mat]
        if not P:
            continue
        vp = ajoute(struct.pack('<%df' % (len(P) * 3), *[c for p in P for c in p]), 34962)
        vn = ajoute(struct.pack('<%df' % (len(N) * 3), *[c for n in N for c in n]), 34962)
        vi = ajoute(struct.pack('<%dI' % len(I), *I), 34963)
        mini = [min(p[k] for p in P) for k in range(3)]
        maxi = [max(p[k] for p in P) for k in range(3)]
        j['accessors'].append({'bufferView': vp, 'componentType': 5126, 'count': len(P),
                               'type': 'VEC3', 'min': mini, 'max': maxi})
        a_pos = len(j['accessors']) - 1
        j['accessors'].append({'bufferView': vn, 'componentType': 5126, 'count': len(N),
                               'type': 'VEC3'})
        a_nor = len(j['accessors']) - 1
        j['accessors'].append({'bufferView': vi, 'componentType': 5125, 'count': len(I),
                               'type': 'SCALAR'})
        a_idx = len(j['accessors']) - 1
        prims.append({'attributes': {'POSITION': a_pos, 'NORMAL': a_nor},
                      'indices': a_idx, 'material': mat_id[mat]})

    for m in j['meshes']:
        if m['name'] == 'Body':
            m['primitives'] = prims
    j['buffers'][0]['byteLength'] = len(buf)

    brut = json.dumps(j, separators=(',', ':')).encode('utf8')
    brut += b' ' * ((4 - len(brut) % 4) % 4)
    b = bytes(buf) + b'\x00' * ((4 - len(buf) % 4) % 4)
    out = b'glTF' + struct.pack('<II', 2, 12 + 8 + len(brut) + 8 + len(b))
    out += struct.pack('<II', len(brut), 0x4E4F534A) + brut
    out += struct.pack('<II', len(b), 0x004E4942) + b
    open(dst, 'wb').write(out)
    return sum(len(par_mat[m][0]) for m in ordre)
