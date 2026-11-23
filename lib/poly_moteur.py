#!/usr/bin/env python3
"""Fabrique un son de moteur bouclable, un par voiture.

CE QU'IL FAUT SAVOIR AVANT DE TOUCHER AUX VALEURS, releve sur le `engine.ogg` du jeu :
il dure **2,367 s** et son spectre est une serie d'harmoniques de **~19 Hz** — les pics
tombent a 95, 114, 152 et 190 Hz, soit 5, 6, 8 et 10 fois 19. C'est le regime moteur ;
le jeu transpose ensuite cette boucle a la vitesse des roues. Une boucle dont la
fondamentale n'est pas la meme donne un moteur qui sonne faux a tous les regimes, et
l'on cherche l'erreur dans le melange.

LA BOUCLE DOIT TOMBER JUSTE : la duree est un nombre ENTIER de cycles (45 / 19 Hz), sans
quoi on entend un clic a chaque tour — une seconde et demie, c'est quarante clics par
minute. Et elle est fondue sur elle-meme aux deux bouts (`raccord`) pour le bruit, qui,
lui, n'est pas periodique.

CE QUI DISTINGUE DEUX MOTEURS, c'est le PROFIL D'HARMONIQUES, pas le volume : un quatre
cylindres pousse les rangs pairs bas (2, 4, 6), un V8 les rangs moyens, une F1 ne vit
que dans les rangs hauts — c'est pour ca qu'elle hurle. Le bruit de fond (`souffle`)
fait l'admission, et `turbo` ajoute le sifflement aigu des deux japonaises.
"""
import math
import struct
import wave

F0 = 19.0            # la fondamentale du jeu, a ne pas changer sans tout reecouter
CYCLES = 45          # 45 / 19 Hz = 2,368 s, la duree de la boucle d'origine
SR = 44100


def _bruit(n, graine):
    """Un bruit reproductible, sans dependance : meme graine, meme son d'un jour a
    l'autre — sinon deux fabrications de suite ne s'enregistrent pas pareil."""
    x = graine or 1
    out = []
    for _ in range(n):
        x = (1103515245 * x + 12345) % (1 << 31)
        out.append(x / (1 << 30) - 1.0)
    return out


def moteur(harmoniques, souffle=0.12, turbo=0.0, rugueux=0.0, graine=7):
    """`harmoniques` : {rang: amplitude}. Rend une liste d'echantillons [-1, 1]."""
    n = int(round(SR * CYCLES / F0))
    sig = [0.0] * n
    for rang, amp in harmoniques.items():
        w = 2 * math.pi * F0 * rang / SR
        ph = (rang * 1.7) % (2 * math.pi)     # dephasage : sinon tout s'aligne et claque
        for i in range(n):
            sig[i] += amp * math.sin(w * i + ph)
    if souffle or turbo or rugueux:
        b = _bruit(n, graine)
        lisse = 0.0
        for i in range(n):
            lisse = 0.82 * lisse + 0.18 * b[i]        # passe-bas : le souffle d'admission
            sig[i] += souffle * lisse * 3.0
            if turbo:
                sig[i] += turbo * math.sin(2 * math.pi * 3100 * i / SR) * (0.6 + 0.4 * lisse)
            if rugueux:
                # un quatre cylindres n'est pas regulier : on module au rythme des temps
                sig[i] *= 1.0 + rugueux * math.sin(2 * math.pi * F0 * 2 * i / SR)
    crete = max(1e-6, max(abs(v) for v in sig))
    return [v / crete * 0.82 for v in sig]


def raccord(sig, ms=40):
    """Fond la fin sur le debut : le bruit, lui, ne boucle pas tout seul."""
    k = int(SR * ms / 1000)
    out = list(sig)
    for i in range(k):
        a = i / k
        out[i] = sig[i] * a + sig[len(sig) - k + i] * (1 - a)
    return out


def ecris_wav(sig, chemin):
    w = wave.open(chemin, 'wb')
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(b''.join(struct.pack('<h', int(max(-1, min(1, v)) * 32000)) for v in sig))
    w.close()


# Cinq moteurs. Les rangs sont ceux qu'on ENTEND : 19 Hz x rang donne la frequence.
MOTEURS = {
    # V8 de F1 : rien en bas, tout entre 300 et 900 Hz — c'est le cri.
    1: dict(harmoniques={8: .25, 12: .55, 16: .85, 20: 1.0, 24: .8, 28: .55, 32: .35, 40: .18},
            souffle=.05, turbo=0, rugueux=0, graine=11),
    # V8 4.0 biturbo de la Senna : grave et plein en bas, un cran de turbo par-dessus.
    # Rangs PAIRS, comme tout V8 — c'est l'ordre d'allumage qui s'entend.
    2: dict(harmoniques={4: .9, 8: 1.0, 12: .72, 16: .45, 20: .28, 28: .12},
            souffle=.13, turbo=.05, rugueux=.04, graine=23),
    # V6 turbo hybride de F1 moderne : haut perche mais pas strident comme le V8 de la
    # 1, et le sifflement de turbo qui le date. Deux F1 au garage doivent s'entendre.
    3: dict(harmoniques={6: .5, 9: .8, 12: 1.0, 16: .75, 20: .5, 26: .3, 34: .15},
            souffle=.07, turbo=.06, rugueux=.02, graine=31),
    # Six/V8 de route : rond, rangs pairs, peu de souffle.
    4: dict(harmoniques={4: .85, 8: 1.0, 12: .6, 16: .35, 20: .2},
            souffle=.08, turbo=0, rugueux=.03, graine=43),
    # Quatre cylindres turbo : rangs pairs bas, irregulier, gros souffle.
    5: dict(harmoniques={2: .9, 4: 1.0, 6: .7, 8: .4, 10: .25, 14: .12},
            souffle=.20, turbo=.05, rugueux=.12, graine=57),
}
