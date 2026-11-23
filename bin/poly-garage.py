#!/usr/bin/env python3
"""Remplit le garage de PolyTrack : cinq voitures, cinq moteurs.

    /home/ubuntu/.venv/bin/python bin/poly-garage.py          # fabrique tout
    /home/ubuntu/.venv/bin/python bin/poly-garage.py --vide   # retire le garage

Chaque voiture va dans `~/.claude/phone_director/poly-mods/voitures/<n>/` :
`models/car.glb` (la carrosserie, voir `lib/poly_voitures.py`) et `audio/engine.mp3` +
`.ogg` (le moteur, voir `lib/poly_moteur.py`). La console les choisit par les touches
**1 a 5**, qui rouvrent la page avec `?v=<n>` ; le serveur pose alors un cookie que les
sous-requetes du jeu emportent.

DEUX CHOSES NE SONT PAS TOUCHEES, et c'est volontaire : le maillage `Collision` (la
physique est deterministe et verifiee) et les COULEURS (`Main` prend celle du joueur,
choisie dans le jeu). On ne dessine que des silhouettes et on ne fabrique que du son.

Il faut l'interpreteur du venv — `lib/poly_moteur.py` n'a besoin de rien, mais ffmpeg
oui, et c'est lui qui encode le mp3 et l'ogg.
"""
import os
import subprocess
import sys

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(RACINE, 'lib'))

from poly_carrosserie import importe_glb, pose         # noqa: E402
from poly_moteur import MOTEURS, ecris_wav, moteur, raccord   # noqa: E402
from poly_voitures import VOITURES                     # noqa: E402

MODS = os.path.expanduser('~/.claude/phone_director/poly-mods')
GARAGE = os.path.join(MODS, 'voitures')
SRC = os.path.expanduser('~/.cache/poly-src/car.glb')
AMONT = 'https://app-polytrack.kodub.com/%s/models/car.glb'


def source(version='0.6.3'):
    """Le modele d'origine, garde une fois : c'est lui qu'on recopie en ne changeant
    que le mesh `Body` — les roues et `Collision` doivent rester les siens."""
    if not os.path.exists(SRC):
        import urllib.request
        os.makedirs(os.path.dirname(SRC), exist_ok=True)
        # UN AGENT DE NAVIGATEUR, sinon **403** : le site est derriere Cloudflare, qui
        # refuse l'agent par defaut de Python. L'erreur ne dit pas « robot », elle dit
        # « Forbidden », et l'on cherche un probleme de chemin qui n'existe pas.
        req = urllib.request.Request(AMONT % version, headers={
            'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) '
                          'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'})
        with urllib.request.urlopen(req, timeout=60) as r:
            open(SRC, 'wb').write(r.read())
    return SRC


def encode(wav, dossier):
    """mp3 ET ogg : le jeu demande les deux et prend celui que le navigateur accepte.
    `-b:a 96k` colle au fichier d'origine (87 kbit/s) — c'est une boucle de moteur, pas
    de la musique, et elle est rechargee a chaque changement de voiture."""
    for ext, codec in (('mp3', 'libmp3lame'), ('ogg', 'libvorbis')):
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-c:a', codec,
                        '-b:a', '96k', os.path.join(dossier, 'engine.' + ext)], check=True)


def main():
    if '--vide' in sys.argv:
        import shutil
        shutil.rmtree(GARAGE, ignore_errors=True)
        return print('garage vide — la voiture du jeu revient')
    src = source()
    for n, v in sorted(VOITURES.items()):
        d = os.path.join(GARAGE, str(n))
        os.makedirs(os.path.join(d, 'models'), exist_ok=True)
        os.makedirs(os.path.join(d, 'audio'), exist_ok=True)
        # DESSINEE PAR NOUS, ou MODELEE AILLEURS : les deux chemins se rejoignent ici.
        # Un modele exterieur garde ses normales et ses materiaux — les recalculer par
        # face ferait une boule a facettes de dix mille polygones.
        cible = os.path.join(d, 'models', 'car.glb')
        if v.get('glb'):
            pts = importe_glb(src, v['glb'], cible, -0.34, v.get('couleurs'), None,
                              v.get('roues', 1.0), v.get('cuire', False))
        else:
            pts = pose(src, cible, v['forme']())
        sig = raccord(moteur(**MOTEURS[n]))
        wav = os.path.join(d, 'audio', 'engine.wav')
        ecris_wav(sig, wav)
        encode(wav, os.path.join(d, 'audio'))
        os.remove(wav)
        print('%d. %-8s %4d %s · moteur %s' % (n, v['nom'], pts,
              'primitives' if v.get('glb') else 'sommets',
              ' '.join(str(k) for k in sorted(MOTEURS[n]['harmoniques']))))
    print('garage pret — touches 1 a 5 dans la console')


main()
