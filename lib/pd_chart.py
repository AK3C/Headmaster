"""Graphes lisibles sur telephone, sans se battre avec la mise en page.

    from pd_chart import figure, bars, label_bars, finish

    fig, ax = figure(title="Commits — Raphael Giavarini",
                     subtitle="4 derniers jours · ASSET_01",
                     hero=("1", "commit sur la periode"),
                     footer="feat: init swap studio · 12:55")
    bars(ax, [0, 1, 0, 0], labels=["Ven", "Sam", "Dim", "Lun"], ylabel="commits")
    label_bars(ax, [0, 1, 0, 0])
    finish(fig, "commits-giavarini")

`figure()` pose la surface sombre, les marges (titre en haut, pied en bas) et
une grille discrete. `finish()` enregistre dans le dossier surveille par
phone_director : le graphe apparait tout seul dans le flux du telephone.

Regles derriere ce helper, valables meme sans lui :
- marges fixes, jamais `tight_layout()` melange a des `fig.text` : c'est ce qui
  fait chevaucher le pied de page et les etiquettes d'axe ;
- le texte reste en encre (blanc/gris), la couleur ne sert qu'aux donnees ;
- une seule serie => pas de legende, on etiquette directement le point utile ;
- pas d'etiquette sur chaque point, pas de double axe Y, pas d'arc-en-ciel.
"""

import os
import re
import time

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch

CHARTS_DIR = os.path.expanduser("~/.claude/phone_director/charts")

# Surface sombre + encres, accordees a l'interface du telephone.
BG = "#080b10"
INK = "#e8edf5"
INK2 = "#6f7e95"
INK3 = "#6e7681"
GRID = "#1a2436"
ZERO = "#2b3138"

# Teintes categorielles, dans cet ordre, jamais recyclees.
SERIES = ["#4cc2ff", "#3fb950", "#d29922", "#bc8cff", "#ff7b72", "#39c5cf"]
ACCENT = SERIES[1]


def figure(title="", subtitle="", hero=None, footer="", size=(9, 4.8), dpi=200):
    """Cree la figure et l'axe deja habilles. `hero` = (chiffre, legende)."""
    fig = plt.figure(figsize=size, dpi=dpi)
    fig.patch.set_facecolor(BG)

    top = 0.66 if hero else 0.74
    bottom = 0.215 if footer else 0.14
    ax = fig.add_axes([0.085, bottom, 0.885, top - bottom])
    ax.set_facecolor(BG)
    ax.tick_params(colors=INK2, labelsize=10, length=0, pad=8)
    ax.grid(axis="y", color=GRID, linewidth=1)
    ax.set_axisbelow(True)
    for s in ax.spines.values():
        s.set_visible(False)

    if title:
        fig.text(0.085, 0.955, title, color=INK, fontsize=15,
                 fontweight="600", va="top", ha="left")
    if subtitle:
        fig.text(0.085, 0.875, subtitle, color=INK2, fontsize=10, va="top", ha="left")
    if hero:
        big, small = hero
        t = fig.text(0.085, 0.79, str(big), color=ACCENT, fontsize=30,
                     fontweight="bold", va="top", ha="left")
        # On mesure le chiffre au lieu de deviner sa largeur : la legende se
        # pose juste apres, quel que soit le nombre de caracteres.
        fig.canvas.draw()
        bb = t.get_window_extent().transformed(fig.transFigure.inverted())
        fig.text(bb.x1 + 0.012, 0.772, small, color=INK2, fontsize=10.5,
                 va="top", ha="left")
    if footer:
        fig.text(0.085, 0.075, footer, color=INK3, fontsize=9,
                 family="monospace", va="top", ha="left")
    return fig, ax


def _round_patch(ax, x, y, w, h, color, rx, ry):
    ax.add_patch(FancyBboxPatch(
        (x, y), w, h,
        boxstyle="round,pad=0,rounding_size=%s" % rx,
        mutation_aspect=ry / rx,
        facecolor=color, edgecolor="none", zorder=3, clip_on=False))


def _px(ax, px=4):
    """Convertit px en unites de donnees, pour des coins arrondis constants."""
    ax.figure.canvas.draw()
    inv = ax.transData.inverted()
    x0, y0 = inv.transform((0, 0))
    x1, y1 = inv.transform((px, px))
    return x1 - x0, y1 - y0


def grouped_bars(ax, groups, labels=None, ylabel=None, legend=True, span=0.72):
    """Plusieurs series cote a cote. `groups` = {"nom": [valeurs], ...}.

    Les teintes sont prises dans l'ordre de SERIES et **suivent la serie**, pas
    son rang : une serie garde sa couleur d'un graphe a l'autre. La legende est
    obligatoire des deux series, et son texte reste en encre.
    """
    names = list(groups.keys())
    cols = {n: SERIES[i % len(SERIES)] for i, n in enumerate(names)}
    n = max(len(v) for v in groups.values())
    vmax = max([max(v) for v in groups.values()] + [1])

    ax.set_xlim(-0.6, n - 0.4)
    ax.set_ylim(0, vmax * 1.18)
    ax.set_xticks(range(n))
    if labels:
        ax.set_xticklabels(labels)
    ax.set_yticks(_ticks(vmax))
    if ylabel:
        ax.set_ylabel(ylabel, color=INK2, fontsize=10)

    rx, ry = _px(ax)
    k = len(names)
    w = span / k
    gap = min(w * 0.12, rx)          # 2 px de surface entre deux remplissages
    for j, name in enumerate(names):
        vals = list(groups[name])
        for i, v in enumerate(vals):
            x = i - span / 2 + j * w
            if v:
                _round_patch(ax, x, 0, w - gap, v, cols[name], rx, ry)
            else:
                _round_patch(ax, x, 0, w - gap, vmax * 0.018, ZERO, rx, ry)

    if legend and k >= 2:
        # On rabaisse l'axe pour loger la legende : sinon elle se pose sur le
        # chiffre-cle. Rien ne doit jamais se chevaucher.
        pos = ax.get_position()
        ax.set_position([pos.x0, pos.y0, pos.width, pos.height - 0.06])
        handles = [plt.Rectangle((0, 0), 1, 1, facecolor=cols[n_], edgecolor="none") for n_ in names]
        leg = ax.legend(handles, names, loc="lower left", bbox_to_anchor=(0, 1.02),
                        ncol=min(k, 4), frameon=False, handlelength=1.4,
                        handleheight=0.7, columnspacing=1.6, fontsize=10)
        for t in leg.get_texts():
            t.set_color(INK2)
    return cols


def bars(ax, values, labels=None, width=0.4, color=None, colors=None, ylabel=None):
    """Barres a extremites arrondies, ancrees sur la ligne de base.

    Cadre l'axe tout seul (c'est la faute classique : des barres dessinees
    hors du cadre parce que personne n'a appele set_ylim). Les valeurs nulles
    deviennent un trait : elles ne doivent pas se lire comme une donnee.
    """
    values = list(values)
    n = len(values)
    vmax = max(values) if values else 1
    vmax = vmax if vmax > 0 else 1

    ax.set_xlim(-0.6, n - 0.4)
    ax.set_ylim(0, vmax * 1.18)
    ax.set_xticks(range(n))
    if labels:
        ax.set_xticklabels(labels)
    ax.set_yticks(_ticks(vmax))
    if ylabel:
        ax.set_ylabel(ylabel, color=INK2, fontsize=10)

    empty_height = vmax * 0.022
    rx, ry = _px(ax)
    base = color or ACCENT
    for i, v in enumerate(values):
        col = (colors[i] if colors else base) if v else ZERO
        _round_patch(ax, i - width / 2, 0, width, v if v else empty_height, col, rx, ry)


def _ticks(vmax):
    """Graduations entieres, cinq au maximum."""
    for step in (1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000):
        if vmax / step <= 5:
            return list(range(0, int(vmax) + step, step))
    return [0, int(vmax)]


def label_point(ax, x, y, text):
    """Etiquette directe, en encre — jamais dans la couleur de la serie."""
    span = ax.get_ylim()[1] - ax.get_ylim()[0]
    ax.text(x, y + span * 0.03, str(text), color=INK, fontsize=13,
            fontweight="bold", ha="center", va="bottom", zorder=4)


def label_bars(ax, values, only_max=False):
    """Etiquette les barres. Par defaut celles qui ne sont pas nulles ;
    `only_max=True` pour n'etiqueter que le sommet (regle : jamais une
    etiquette sur chaque point quand il y en a beaucoup)."""
    values = list(values)
    top = max(values) if values else 0
    for i, v in enumerate(values):
        if not v:
            continue
        if only_max and v != top:
            continue
        label_point(ax, i, v, v)


def finish(fig, name="graphe"):
    """Enregistre le graphe la ou le telephone le verra. Retourne le chemin."""
    os.makedirs(CHARTS_DIR, exist_ok=True)
    slug = re.sub(r"[^a-zA-Z0-9_-]+", "-", name).strip("-").lower() or "graphe"
    path = os.path.join(CHARTS_DIR, "%d-%s.png" % (int(time.time()), slug))
    fig.savefig(path, facecolor=BG)
    plt.close(fig)
    # Marque d'auteur, lue puis effacee par le hook : c'est elle qui fait remonter le
    # graphe, et vers ce seul agent. Sans elle (pd test, un script lance a la main),
    # l'image reste sur le disque sans s'inviter dans une conversation.
    agent = os.environ.get("PHONE_DIRECTOR_AGENT_ID", "")
    if agent:
        with open(path + ".by", "w") as fh:
            fh.write(agent)
    print(path)
    return path
