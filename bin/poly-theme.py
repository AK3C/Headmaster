#!/usr/bin/env python3
"""Habille PolyTrack — un theme = des materiaux, et une couleur de terrain.

    python3 bin/poly-theme.py singer            # pose le theme
    python3 bin/poly-theme.py rien              # retire tout, le jeu revient

CE QU'UN THEME TOUCHE, ET RIEN D'AUTRE : les materiaux des `.glb` (couleur, metal,
rugosite, emissif) et la couleur du terrain, qui est un entier dans le bundle. **Aucune
geometrie, aucun nom, et jamais le maillage `Collision`** — la physique de ce jeu est
deterministe et il le verifie lui-meme ; une voiture qui ne roule plus pareil, ce sont
des temps qui ne valent rien dans un classement partage.

LE PIEGE DU PBR, paye deux fois (ici et sur Virages) : un materiau METALLIQUE ne fait
que refleter, et sans carte d'environnement il n'a rien a refleter — il vire au NOIR.
Une carrosserie laquee, c'est `metal: 0` et une rugosite BASSE, pas du metal.

Les modeles d'origine sont telecharges une fois dans `~/.cache/poly-src/`.
"""
import json, os, shutil, struct, sys, urllib.request

MODS = os.path.expanduser('~/.claude/phone_director/poly-mods')
SRC = os.path.expanduser('~/.cache/poly-src')
AMONT = 'https://app-polytrack.kodub.com/%s/models/%s'
FICHIERS = ['car.glb', 'road.glb', 'blocks.glb']

THEMES = {
  # Le fond d'ecran de l'app : 911 noire laquee, jantes bronze, ruelle de brique,
  # lampadaires ambre. Tout est sombre SAUF ce que la lumiere accroche.
  'singer': {
    'car.glb': {
      'Main':       {'metal': 0.0, 'rugueux': 0.08},
      'Rim':        {'couleur': [0.42, 0.30, 0.13], 'metal': 1.0, 'rugueux': 0.35},
      'Metal':      {'couleur': [0.35, 0.35, 0.37], 'metal': 1.0, 'rugueux': 0.30},
      'Tire':       {'couleur': [0.045, 0.045, 0.05], 'metal': 0.0, 'rugueux': 0.95},
      'AirIntake':  {'couleur': [0.07, 0.07, 0.08], 'metal': 0.0, 'rugueux': 0.70},
      'BrakeLight': {'lumiere': [1.0, 0.42, 0.06]},
    },
    'road.glb': {
      'Road':        {'couleur': [0.085, 0.085, 0.095], 'metal': 0.0, 'rugueux': 0.28},
      'RoadBarrier': {'couleur': [0.26, 0.13, 0.09], 'metal': 0.0, 'rugueux': 0.85},
      'RoadEdgeRed': {'couleur': [0.52, 0.14, 0.05]},
      'Checkpoint':  {'lumiere': [0.90, 0.45, 0.08]},
    },
    'blocks.glb': {'BlockSurface': {'couleur': [0.20, 0.105, 0.075], 'metal': 0.0, 'rugueux': 0.9}},
    'terrain': 0x2b2e33,
  },
  # NFSU2 : bitume mouille, neons magenta et cyan, chrome partout.
  'underground': {
    'car.glb': {
      'Main':       {'metal': 0.0, 'rugueux': 0.05},
      'Rim':        {'couleur': [0.88, 0.89, 0.93], 'metal': 1.0, 'rugueux': 0.08},
      'Metal':      {'couleur': [0.80, 0.82, 0.88], 'metal': 1.0, 'rugueux': 0.12},
      'Tire':       {'couleur': [0.04, 0.04, 0.045], 'metal': 0.0, 'rugueux': 0.95},
      'AirIntake':  {'couleur': [0.06, 0.06, 0.07], 'metal': 0.0, 'rugueux': 0.60},
      'BrakeLight': {'lumiere': [1.0, 0.05, 0.25]},
    },
    'road.glb': {
      'Road':        {'couleur': [0.055, 0.055, 0.07], 'metal': 0.0, 'rugueux': 0.12},
      'RoadBarrier': {'couleur': [0.07, 0.07, 0.10], 'metal': 0.3, 'rugueux': 0.40},
      'RoadEdgeRed': {'couleur': [0.75, 0.05, 0.45], 'lumiere': [0.55, 0.03, 0.33]},
      'StartLine':   {'lumiere': [0.0, 0.55, 0.65]},
      'Checkpoint':  {'lumiere': [0.0, 0.65, 0.75]},
    },
    'blocks.glb': {'BlockSurface': {'couleur': [0.075, 0.08, 0.13], 'metal': 0.2, 'rugueux': 0.35}},
    'terrain': 0x151a2b,
  },
}


def source(nom, version):
    os.makedirs(SRC, exist_ok=True)
    f = os.path.join(SRC, nom)
    if not os.path.exists(f):
        with urllib.request.urlopen(AMONT % (version, nom), timeout=60) as r:
            open(f, 'wb').write(r.read())
    return f


def lire(p):
    d = open(p, 'rb').read()
    length = struct.unpack('<I', d[8:12])[0]
    off, ch = 12, []
    while off < length:
        clen, ctype = struct.unpack('<II', d[off:off + 8])
        ch.append(bytes(d[off + 8:off + 8 + clen]))
        off += 8 + clen
    return json.loads(ch[0].decode('utf8')), ch[1]


def ecrire(j, bin_, dst):
    """Un `.glb`, c'est deux morceaux alignes sur 4 octets : le glTF en JSON, puis le
    binaire. Rater l'alignement donne un fichier que le chargeur refuse sans rien dire."""
    brut = json.dumps(j, separators=(',', ':')).encode('utf8')
    brut += b' ' * ((4 - len(brut) % 4) % 4)
    b = bin_ + b'\x00' * ((4 - len(bin_) % 4) % 4)
    out = b'glTF' + struct.pack('<II', 2, 12 + 8 + len(brut) + 8 + len(b))
    out += struct.pack('<II', len(brut), 0x4E4F534A) + brut
    out += struct.pack('<II', len(b), 0x004E4942) + b
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    open(dst, 'wb').write(out)


def pose(nom, regles, version):
    j, b = lire(source(nom, version))
    touches = []
    for m in j.get('materials', []):
        r = regles.get(m.get('name'))
        if not r:
            continue
        pbr = m.setdefault('pbrMetallicRoughness', {})
        if 'couleur' in r: pbr['baseColorFactor'] = list(r['couleur']) + [1]
        if 'metal' in r: pbr['metallicFactor'] = r['metal']
        if 'rugueux' in r: pbr['roughnessFactor'] = r['rugueux']
        if 'lumiere' in r: m['emissiveFactor'] = list(r['lumiere'])
        touches.append(m.get('name'))
    ecrire(j, b, os.path.join(MODS, 'models', nom))
    return touches


def main():
    quoi = sys.argv[1] if len(sys.argv) > 1 else ''
    version = sys.argv[2] if len(sys.argv) > 2 else '0.6.3'
    if quoi in ('rien', 'retire', 'off'):
        shutil.rmtree(MODS, ignore_errors=True)
        return print('mods retires — le jeu revient a son habit d origine')
    if quoi not in THEMES:
        return print('themes : ' + ', '.join(THEMES) + ' · ou « rien » pour retirer')
    t = THEMES[quoi]
    for f in FICHIERS:
        print(f, '→', ', '.join(pose(f, t[f], version)))
    # La couleur du terrain n'est dans aucun fichier : c'est un entier du bundle, unique,
    # donc remplacable par motif. Le relais ignore un motif qui n'apparait pas exactement
    # une fois — a la prochaine version du jeu, ca ne cassera rien, ca ne s'appliquera plus.
    json.dump([{'de': '3495480', 'vers': str(t['terrain']),
                'quoi': 'terrain ete → %s (#%06x)' % (quoi, t['terrain'])}],
              open(os.path.join(MODS, 'bundle.json'), 'w'), ensure_ascii=False)
    print('terrain → #%06x · theme « %s » pose' % (t['terrain'], quoi))


main()
