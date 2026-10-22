# Maquettes — refonte de l'app des agents (22 octobre 2026)

Quatre propositions pour la colonne de gauche : **tous les workspaces visibles a la
fois, avec tous leurs agents**, pour ne plus avoir a changer d'espace.

| fichier | direction |
|---|---|
| `v1.html` | sections — un en-tete par projet, cartes d'agents dessous |
| `v2.html` | console — monospace dense, les 8 agents tiennent sans defiler |
| `v3.html` | urgence — une seule liste triee par etat, le projet en etiquette |
| `v5.html` | **retenu** — sections (v1) + barre de saisie monospace de la console |
| `v4.html` | veille — groupe par projet, chaque agent montre son etape en cours |

Quatre propositions pour le **panneau de conversation**, toutes avec la colonne
retenue (sections) et la saisie console :

| fichier | direction |
|---|---|
| `c1.html` | document — plus de bulles, les reponses en pleine lecture, les outils replies |
| `c2.html` | recit \| machine — ce que l'agent DIT a gauche, ce qu'il FAIT en colonne a droite |
| `c3.html` | chapitres — un bloc pliable par tour, les anciens tours reduits a une ligne |
| `c4.html` | terminal — monospace integral, horodatage en marge, hierarchie par la couleur |

Ce sont des pages statiques : aucune ne touche a `public/index.html`. Chacune montre la
vue large (1000 px) et la vue telephone (390 px) cote a cote.

Regenerer les captures :

```bash
google-chrome --headless --no-sandbox --disable-gpu --hide-scrollbars \
  --virtual-time-budget=3000 --window-size=1500,920 \
  --screenshot=/tmp/v1.png file://$PWD/docs/maquettes/v1.html
```
