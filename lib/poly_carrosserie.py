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
import math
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


def pose(src, dst, pieces, roues=1.0):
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
    if roues != 1.0:
        remplace_roues(j, buf, max(0.004, roues), 0.30 if roues else 0.02, ajoute)
    j['buffers'][0]['byteLength'] = len(buf)

    brut = json.dumps(j, separators=(',', ':')).encode('utf8')
    brut += b' ' * ((4 - len(brut) % 4) % 4)
    b = bytes(buf) + b'\x00' * ((4 - len(buf) % 4) % 4)
    out = b'glTF' + struct.pack('<II', 2, 12 + 8 + len(brut) + 8 + len(b))
    out += struct.pack('<II', len(brut), 0x4E4F534A) + brut
    out += struct.pack('<II', len(b), 0x004E4942) + b
    open(dst, 'wb').write(out)
    return sum(len(par_mat[m][0]) for m in ordre)


def remplace_roues(j, buf, rayon=0.26, largeur=0.30, ajoute=None):
    '''Remplace les roues DU JEU par les notres — on ne peut pas toucher aux siennes.

    LE MODELE DU JEU EST COMPRESSE EN **DRACO** (`KHR_draco_mesh_compression`) : les
    accessors de ses roues n'ont pas de `bufferView`, leur geometrie vit dans un flux
    compresse qu'on ne sait pas decoder ici. Tout ce qu'on croyait leur faire — les
    rapetisser, les descendre — ne faisait donc RIEN, en silence, et la voiture restait
    perchee sur des pneus de 0,33 de rayon pour une caisse de 0,86 de haut.

    On les redessine : un pneu (cylindre d'axe X, le jeu fait tourner la roue autour de
    X) et une jante a chaque flanc. Les materiaux gardent leurs noms — `Tire` et `Rim`
    sont repeints par le joueur dans le Garage, et c'est tres bien ainsi.

    Le pneu est pose pour que son BAS reste a −0,33 du moyeu quel que soit le rayon :
    le jeu place le centre de roue a hauteur fixe, un pneu plus petit centre dessus
    flotterait au-dessus de la piste.
    '''
    mat_id = {m['name']: i for i, m in enumerate(j['materials'])}
    cotes = 14
    bas = -(0.331 - rayon)          # le contact au sol ne bouge pas
    pneu_s, pneu_f = [], []
    for i in range(cotes):
        a = (i + 0.5) / cotes * 6.283185307
        y, z = bas + rayon * math.sin(a), rayon * math.cos(a)
        pneu_s += [(-largeur / 2, y, z), (largeur / 2, y, z)]
    for i in range(cotes):
        k2 = (i + 1) % cotes
        pneu_f.append((i * 2, k2 * 2, k2 * 2 + 1, i * 2 + 1))
    jante_s, jante_f = [], []
    rj = rayon * 0.62
    for cote in (-1, 1):
        base = len(jante_s)
        x = cote * (largeur / 2 + 0.004)
        for i in range(cotes):
            a = (i + 0.5) / cotes * 6.283185307
            jante_s.append((x, bas + rj * math.sin(a), rj * math.cos(a)))
        ordre = range(cotes) if cote > 0 else range(cotes - 1, -1, -1)
        jante_f.append(tuple(base + i for i in ordre))

    prims = []
    for nom, (sommets, faces) in (('Tire', (pneu_s, pneu_f)), ('Rim', (jante_s, jante_f))):
        pos, nor, idx = triangles(sommets, faces)
        plat = [c for p in pos for c in p]
        nplat = [c for n in nor for c in n]
        vp = ajoute(struct.pack('<%df' % len(plat), *plat), 34962)
        vn = ajoute(struct.pack('<%df' % len(nplat), *nplat), 34962)
        vi = ajoute(struct.pack('<%dI' % len(idx), *idx), 34963)
        j['accessors'].append({'bufferView': vp, 'componentType': 5126, 'count': len(pos),
                               'type': 'VEC3',
                               'min': [min(q[k] for q in pos) for k in range(3)],
                               'max': [max(q[k] for q in pos) for k in range(3)]})
        a_pos = len(j['accessors']) - 1
        j['accessors'].append({'bufferView': vn, 'componentType': 5126,
                               'count': len(nor), 'type': 'VEC3'})
        a_nor = len(j['accessors']) - 1
        j['accessors'].append({'bufferView': vi, 'componentType': 5125,
                               'count': len(idx), 'type': 'SCALAR'})
        prims.append({'attributes': {'POSITION': a_pos, 'NORMAL': a_nor},
                      'indices': len(j['accessors']) - 1,
                      'material': mat_id.get(nom, 0)})

    n = 0
    for m in j['meshes']:
        if m['name'].startswith('Wheel'):
            m['primitives'] = [dict(p) for p in prims]
            n += 1
    return n


def redimensionne_roues(j, buf, k):
    '''Rapetisse les roues DU JEU, dans le fichier qu'on lui sert.

    Elles sont enormes : rayon 0,33 pour une caisse de 0,72 de haut, soit la hauteur
    entiere du flanc. C'est le parti pris du jeu — une voiture de dessin anime — et il
    ecrase toute carrosserie un peu realiste posee a cote.

    ON NE TOUCHE QU'AU DESSIN. Les POSITIONS restent celles de la physique (z = +1,38 et
    −1,56) : elles ne sont pas dans ce fichier, et un pneu plus petit ne change ni
    l'adherence ni le deplacement — le moteur physique est en WebAssembly et ne lit pas
    les modeles. On rapetisse autour du MOYEU, pas du sol, sinon la voiture s'enfonce.
    '''
    # ZERO = ON LES ENTERRE. Un modele qui apporte SES roues (une F1 les a dans le meme
    # maillage) n'a pas besoin de celles du jeu. **On ne peut pas les SUPPRIMER** :
    # vider les primitives d'un `Wheel` fait tomber le jeu sur « Mesh "Wheel0" is not a
    # valid mesh », ecran d'erreur compris — il les charge par leur nom et exige un
    # maillage. On les reduit donc a un point et on les descend de quatre unites, sous
    # la piste : invisibles, mais toujours la pour qui les cherche.
    enterre = 0.0
    if k == 0:
        k, enterre = 0.002, -4.0
    else:
        # UN PNEU PLUS PETIT DOIT RESTER AU SOL. Le jeu pose le centre de la roue a
        # y = −0,01 et le rayon vaut 0,33 : rapetisser autour du moyeu souleve le bas
        # du pneu d'autant. A 72 %, les quatre roues flottaient **neuf centimetres**
        # au-dessus de la piste — la voiture avait l'air perchee, et c'est ce qu'on
        # voyait sans savoir le nommer. On redescend le moyeu de ce qu'on a retire.
        enterre = -(1 - k) * 0.33
    vus = set()
    for m in j['meshes']:
        if not m['name'].startswith(('Wheel', 'Suspension')):
            continue
        for p in m['primitives']:
            a_i = p['attributes']['POSITION']
            if a_i in vus:
                continue
            vus.add(a_i)
            a = j['accessors'][a_i]
            if 'bufferView' not in a:      # accessor creux (tout a zero) : rien a faire
                continue
            bv = j['bufferViews'][a['bufferView']]
            debut = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
            n = a['count'] * 3
            vals = list(struct.unpack_from('<%df' % n, buf, debut))
            for i in range(0, n, 3):
                vals[i] *= k          # largeur : le pneu s'affine avec le reste
                vals[i + 1] = vals[i + 1] * k + enterre   # rayon, autour du moyeu
                vals[i + 2] *= k
            struct.pack_into('<%df' % n, buf, debut, *vals)
            a['min'] = [a['min'][0] * k, a['min'][1] * k + enterre, a['min'][2] * k]
            a['max'] = [a['max'][0] * k, a['max'][1] * k + enterre, a['max'][2] * k]
    return len(vus)


def lis_glb(chemin):
    """Rend (json, buffer) d'un `.glb`. Deux morceaux alignes sur 4 octets."""
    d = open(chemin, 'rb').read()
    length = struct.unpack('<I', d[8:12])[0]
    off, ch = 12, []
    while off < length:
        clen, ctype = struct.unpack('<II', d[off:off + 8])
        ch.append(bytes(d[off + 8:off + 8 + clen]))
        off += 8 + clen
    return json.loads(ch[0].decode('utf8')), ch[1]


def _lit_accessor(j, buf, idx):
    """Les valeurs d'un accessor, a plat. Gere les trois types qu'un exporteur
    glTF emploie pour un maillage : float32, uint16 et uint32."""
    a = j['accessors'][idx]
    bv = j['bufferViews'][a['bufferView']]
    debut = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    taille = {5126: 4, 5125: 4, 5123: 2, 5121: 1}[a['componentType']]
    comp = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
    fmt = {5126: 'f', 5125: 'I', 5123: 'H', 5121: 'B'}[a['componentType']]
    n = a['count'] * comp
    pas = bv.get('byteStride')
    if pas and pas != taille * comp:         # entrelace : on relit ligne a ligne
        out = []
        for i in range(a['count']):
            o = debut + i * pas
            out.extend(struct.unpack_from('<%d%s' % (comp, fmt), buf, o))
        return out, comp
    return list(struct.unpack_from('<%d%s' % (n, fmt), buf, debut)), comp


def cuis_texture(jm, bm, p, palette=14):
    '''Range les triangles d'une primitive par la COULEUR de sa texture.

    POURQUOI : ce jeu n'affiche pas les textures. Il lit la couleur de base d'un
    materiau et rien d'autre — une F1 texturee arrive donc toute blanche, et l'on
    cherche l'erreur dans les UV (qui sont bons, image comprise, verifie). La seule
    facon de garder une livree est de la **cuire dans la geometrie** : on echantillonne
    la texture au centre de chaque triangle, on reduit a une petite palette, et chaque
    couleur devient un materiau a plat.

    C'est aussi ce qui convient au jeu : dix aplats sur une voiture facettee, c'est son
    langage ; une photo de 4096 pixels ne l'aurait jamais ete.

    Rend {couleur (r,g,b) : [indices de triangles]}, ou None si rien a cuire.
    '''
    from PIL import Image
    import io
    mat = jm['materials'][p['material']] if 'material' in p else None
    bct = (mat or {}).get('pbrMetallicRoughness', {}).get('baseColorTexture')
    if not bct or 'TEXCOORD_0' not in p['attributes']:
        return None
    t = jm['textures'][bct['index']]
    img = jm['images'][t['source']]
    if 'bufferView' not in img:
        return None
    bv = jm['bufferViews'][img['bufferView']]
    o = bv.get('byteOffset', 0)
    im = Image.open(io.BytesIO(bm[o:o + bv['byteLength']])).convert('RGB')
    # ON REDUIT, MAIS PAS TROP. A 256 pixels, un pneu noir de deux centimetres dans
    # l'atlas se melange au rouge d'a cote et la roue sort rose : le redimensionnement
    # MOYENNE les couleurs voisines, et c'est exactement ce qu'on ne veut pas sur une
    # livree a aplats. 1024 garde les pieces separees sans couter de secondes.
    petite = im.resize((1024, 1024)).quantize(colors=palette).convert('RGB')
    px = petite.load()
    cote = petite.size[0] - 1
    uv = _lit_accessor(jm, bm, p['attributes']['TEXCOORD_0'])[0]
    idx = _lit_accessor(jm, bm, p['indices'])[0]
    groupes = {}
    for i in range(0, len(idx) - 2, 3):
        u = sum(uv[idx[i + k] * 2] for k in range(3)) / 3
        v = sum(uv[idx[i + k] * 2 + 1] for k in range(3)) / 3
        x = min(cote, max(0, int(u * cote)))
        y = min(cote, max(0, int((1 - v) * cote)))   # glTF compte V vers le bas
        groupes.setdefault(px[x, y], []).append(i)
    return groupes


def _pose_primitive(jj, buf, ajoute, mat_id, prims, nom, pos, nor, idx, uv, mat):
    '''Ecrit une primitive de plus dans le fichier du jeu, avec son materiau a plat.

    ON NE GARDE QUE LES SOMMETS UTILISES. Reposer le tableau entier pour chacune des
    dix couleurs cuites donnait un fichier de **9 Mo** pour une voiture : dix fois onze
    mille sommets dont on n'utilise qu'un dixieme a chaque fois. On remappe donc les
    indices sur un tableau reduit — c'est la difference entre une cartouche qui se
    charge et une qui se telecharge.
    '''
    if nom not in mat_id:
        jj['materials'].append({'name': nom, 'pbrMetallicRoughness': {
            'baseColorFactor': list(mat['couleur']) + [1],
            'metallicFactor': mat.get('metal', 0.0),
            'roughnessFactor': mat.get('rugueux', 0.45)}})
        mat_id[nom] = len(jj['materials']) - 1
    vus, remap, npos, nnor = {}, [], [], []
    for i in idx:
        if i not in vus:
            vus[i] = len(vus)
            npos.extend(pos[i * 3:i * 3 + 3])
            nnor.extend(nor[i * 3:i * 3 + 3] if len(nor) > i * 3 + 2 else (0.0, 1.0, 0.0))
        remap.append(vus[i])
    pos, nor, idx = npos, nnor, remap
    vp = ajoute(struct.pack('<%df' % len(pos), *pos), 34962)
    vn = ajoute(struct.pack('<%df' % len(nor), *nor), 34962)
    vi = ajoute(struct.pack('<%dI' % len(idx), *idx), 34963)
    P = [pos[i:i + 3] for i in range(0, len(pos), 3)]
    jj['accessors'].append({'bufferView': vp, 'componentType': 5126, 'count': len(P),
                            'type': 'VEC3',
                            'min': [min(q[k] for q in P) for k in range(3)],
                            'max': [max(q[k] for q in P) for k in range(3)]})
    a_pos = len(jj['accessors']) - 1
    jj['accessors'].append({'bufferView': vn, 'componentType': 5126,
                            'count': len(nor) // 3, 'type': 'VEC3'})
    a_nor = len(jj['accessors']) - 1
    jj['accessors'].append({'bufferView': vi, 'componentType': 5125,
                            'count': len(idx), 'type': 'SCALAR'})
    prims.append({'attributes': {'POSITION': a_pos, 'NORMAL': a_nor},
                  'indices': len(jj['accessors']) - 1, 'material': mat_id[nom]})


def importe_glb(src_jeu, src_modele, dst, dy=-0.34, couleurs=None, materiau_defaut=None,
                roues=1.0, cuire=False):
    """Pose le maillage d'un `.glb` EXTERIEUR a la place du `Body` du jeu.

    C'est le chemin pour une vraie voiture modelee (Blender, telechargee) plutot qu'une
    silhouette dessinee par nous. Trois choses qu'il fait et qu'on oublierait :

      — **les normales du modele sont GARDEES** telles quelles. Les recalculer par face,
        comme on le fait pour nos silhouettes, transformerait une carrosserie lisse en
        boule a facettes — ce qui est joli sur douze polygones et sale sur dix mille ;
      — **tout descend de `dy`** : un modele exporte est pose au sol (y = 0), le jeu
        veut son plancher a −0,34. Sans ce decalage la voiture flotte, et l'on cherche
        l'erreur dans l'echelle ;
      — **les materiaux sont RECOPIES avec leur nom**, donc le jeu n'y touche pas
        (il ne connait que les siens). `couleurs` permet d'en corriger : un exporteur
        rend souvent un materiau sans `baseColorFactor` — il devient blanc — et c'est
        justement la peinture principale.
    """
    jj, bj = lis_glb(src_jeu)
    jm, bm = lis_glb(src_modele)
    buf = bytearray(bj)
    corr = couleurs or {}

    def ajoute(donnees, cible):
        while len(buf) % 4:
            buf.append(0)
        debut = len(buf)
        buf.extend(donnees)
        bv = {'buffer': 0, 'byteOffset': debut, 'byteLength': len(donnees)}
        if cible:
            bv['target'] = cible
        jj['bufferViews'].append(bv)
        return len(jj['bufferViews']) - 1

    mat_id = {m['name']: i for i, m in enumerate(jj['materials'])}

    def porte_texture(src_mat):
        """Recopie l'image d'un materiau du modele dans le fichier du jeu.

        SANS ELLE, LA VOITURE SORT BLANCHE : un modele texture n'a qu'un materiau pour
        toute la carrosserie, et sa couleur de base est le gris par defaut — ce sont les
        PIXELS qui portent les sponsors, les numeros, les grilles. Il faut donc copier
        trois choses, et les trois ensemble : l'image (dans le buffer), le `sampler`,
        et l'entree `textures` qui les relie. Copier l'image seule ne montre rien.
        """
        pbr = src_mat.get('pbrMetallicRoughness', {})
        bct = pbr.get('baseColorTexture')
        if not bct:
            return None
        t = jm['textures'][bct['index']]
        img = jm['images'][t['source']]
        if 'bufferView' not in img:
            return None
        bv = jm['bufferViews'][img['bufferView']]
        donnees = bm[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
        vi = ajoute(donnees, None)
        jj.setdefault('images', []).append({'bufferView': vi,
                                            'mimeType': img.get('mimeType', 'image/png')})
        jj.setdefault('samplers', []).append(
            jm['samplers'][t['sampler']] if 'sampler' in t and jm.get('samplers')
            else {'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497})
        jj.setdefault('textures', []).append({'source': len(jj['images']) - 1,
                                              'sampler': len(jj['samplers']) - 1})
        return {'index': len(jj['textures']) - 1}

    prims = []
    for mesh in jm['meshes']:
        for p in mesh['primitives']:
            pos, _ = _lit_accessor(jm, bm, p['attributes']['POSITION'])
            nor = _lit_accessor(jm, bm, p['attributes']['NORMAL'])[0] \
                if 'NORMAL' in p['attributes'] else [0.0] * len(pos)
            idx = _lit_accessor(jm, bm, p['indices'])[0] if 'indices' in p \
                else list(range(len(pos) // 3))
            uv = _lit_accessor(jm, bm, p['attributes']['TEXCOORD_0'])[0] \
                if 'TEXCOORD_0' in p['attributes'] else None
            for i in range(1, len(pos), 3):
                pos[i] += dy
            cuites = cuis_texture(jm, bm, p) if cuire else None
            if cuites:
                for coul, tris in cuites.items():
                    sous = list(p)
                    nom_c = 'Pd_%02x%02x%02x' % coul
                    jeu_idx = [idx[i + k] for i in tris for k in range(3)]
                    _pose_primitive(jj, buf, ajoute, mat_id, prims, nom_c, pos, nor,
                                    jeu_idx, uv,
                                    {'couleur': [c / 255 for c in coul], 'rugueux': 0.4})
                continue
            nom = jm['materials'][p['material']]['name'] if 'material' in p \
                else (materiau_defaut or 'PdNoir')
            if nom not in mat_id:
                src = jm['materials'][p['material']] if 'material' in p else {}
                pbr = dict(src.get('pbrMetallicRoughness', {}))
                d = corr.get(nom)
                if d:
                    pbr['baseColorFactor'] = list(d['couleur']) + [1]
                    pbr['metallicFactor'] = d.get('metal', 0)
                    pbr['roughnessFactor'] = d.get('rugueux', 0.5)
                tex = porte_texture(src) if not d else None
                if tex:
                    pbr['baseColorTexture'] = tex
                    pbr['baseColorFactor'] = [1, 1, 1, 1]
                else:
                    pbr.pop('baseColorTexture', None)
                pbr.setdefault('baseColorFactor', [0.6, 0.6, 0.62, 1])
                m = {'name': nom, 'pbrMetallicRoughness': pbr}
                if d and d.get('lumiere'):
                    m['emissiveFactor'] = list(d['lumiere'])
                jj['materials'].append(m)
                mat_id[nom] = len(jj['materials']) - 1
            vp = ajoute(struct.pack('<%df' % len(pos), *pos), 34962)
            vn = ajoute(struct.pack('<%df' % len(nor), *nor), 34962)
            a_uv = None
            if uv:
                vu = ajoute(struct.pack('<%df' % len(uv), *uv), 34962)
                jj['accessors'].append({'bufferView': vu, 'componentType': 5126,
                                        'count': len(uv) // 2, 'type': 'VEC2'})
                a_uv = len(jj['accessors']) - 1
            vi = ajoute(struct.pack('<%dI' % len(idx), *idx), 34963)
            P = [pos[i:i + 3] for i in range(0, len(pos), 3)]
            jj['accessors'].append({'bufferView': vp, 'componentType': 5126,
                                    'count': len(P), 'type': 'VEC3',
                                    'min': [min(p[k] for p in P) for k in range(3)],
                                    'max': [max(p[k] for p in P) for k in range(3)]})
            a_pos = len(jj['accessors']) - 1
            jj['accessors'].append({'bufferView': vn, 'componentType': 5126,
                                    'count': len(nor) // 3, 'type': 'VEC3'})
            a_nor = len(jj['accessors']) - 1
            jj['accessors'].append({'bufferView': vi, 'componentType': 5125,
                                    'count': len(idx), 'type': 'SCALAR'})
            attrs = {'POSITION': a_pos, 'NORMAL': a_nor}
            if a_uv is not None:
                attrs['TEXCOORD_0'] = a_uv
            prims.append({'attributes': attrs, 'indices': len(jj['accessors']) - 1,
                          'material': mat_id[nom]})

    for m in jj['meshes']:
        if m['name'] == 'Body':
            m['primitives'] = prims
    # `roues` est un RAYON en metres (0,26 par exemple), ou 0 pour les faire disparaitre.
    # On REMPLACE au lieu de redimensionner : celles du jeu sont en Draco et ne se
    # touchent pas (voir `remplace_roues`).
    if roues != 1.0:
        remplace_roues(jj, buf, max(0.004, roues), 0.30 if roues else 0.02, ajoute)
    jj['buffers'][0]['byteLength'] = len(buf)
    brut = json.dumps(jj, separators=(',', ':')).encode('utf8')
    brut += b' ' * ((4 - len(brut) % 4) % 4)
    b = bytes(buf) + b'\x00' * ((4 - len(buf) % 4) % 4)
    out = b'glTF' + struct.pack('<II', 2, 12 + 8 + len(brut) + 8 + len(b))
    out += struct.pack('<II', len(brut), 0x4E4F534A) + brut
    out += struct.pack('<II', len(b), 0x004E4942) + b
    open(dst, 'wb').write(out)
    return len(prims)
