#!/usr/bin/env python3
"""Quota Claude en cours — lu dans les transcripts (~/.claude/projects/**/*.jsonl).

Les fenetres font 5 h et sont ancrees sur le reset d'Antoine : 03:30 UTC.
Le jeton d'abonnement n'expose pas le compteur officiel (scope user:profile
refuse), donc la jauge est calibree sur le PIC observe : la fenetre la plus
chargee de l'historique vaut 100 %. C'est une estimation, et elle ne voit que
les agents de cette machine.
"""
import glob, json, os, datetime as dt, collections, sys

PRIX = {'claude-opus-5': (5, 25), 'claude-opus-4-8': (5, 25),
        'claude-sonnet-5': (2, 10), 'claude-haiku-4-5': (1, 5),
        'claude-fable-5-1': (10, 50)}
RESET_H, RESET_M, DUREE = 3, 30, 5          # 03:30 UTC, fenetres de 5 h
RACINE = os.path.expanduser('~/.claude/projects')


def fenetre(t):
    a = t.replace(hour=RESET_H, minute=RESET_M, second=0, microsecond=0)
    if t < a:
        a -= dt.timedelta(days=1)
    return a + dt.timedelta(hours=DUREE * int((t - a).total_seconds() // (DUREE * 3600)))


def releve():
    """[(instant, cout)] dedoublonne par requestId."""
    vus, out = set(), []
    for f in glob.glob(os.path.join(RACINE, '*', '*.jsonl')):
        for ligne in open(f, errors='replace'):
            if '"usage"' not in ligne:
                continue
            try:
                d = json.loads(ligne)
            except ValueError:
                continue
            m = d.get('message') or {}
            u = m.get('usage')
            if not u or d.get('type') != 'assistant':
                continue
            mod = m.get('model') or ''
            if mod not in PRIX:                       # <synthetic> : pas un appel
                continue
            rid = d.get('requestId') or m.get('id')
            ts = d.get('timestamp')
            if not rid or not ts or rid in vus:
                continue
            vus.add(rid)
            pin, pout = PRIX[mod]
            cc = u.get('cache_creation') or {}
            w5 = cc.get('ephemeral_5m_input_tokens', 0)
            w1 = cc.get('ephemeral_1h_input_tokens', 0)
            if not (w5 or w1):
                w5 = u.get('cache_creation_input_tokens', 0)
            cout = (u.get('input_tokens', 0) * pin
                    + w5 * pin * 1.25 + w1 * pin * 2
                    + u.get('cache_read_input_tokens', 0) * pin * 0.1
                    + u.get('output_tokens', 0) * pout) / 1e6
            out.append((dt.datetime.fromisoformat(ts.replace('Z', '+00:00')), cout))
    out.sort()
    return out


def main():
    appels = releve()
    par_f = collections.defaultdict(float)
    for t, c in appels:
        par_f[fenetre(t)] += c
    maintenant = dt.datetime.now(dt.timezone.utc)
    f0 = fenetre(maintenant)
    pic = max(v for k, v in par_f.items() if k != f0) if len(par_f) > 1 else 1.0
    cumul, xs, ys = 0.0, [], []
    for t, c in appels:
        if fenetre(t) != f0:
            continue
        cumul += c
        xs.append((t - f0).total_seconds() / 3600)
        ys.append(cumul / pic * 100)
    pct = cumul / pic * 100
    ecoule = (maintenant - f0).total_seconds() / 3600
    fin = f0 + dt.timedelta(hours=DUREE)

    from pd_chart import figure, finish, SERIES, INK2, GRID
    fig, ax = figure(
        title="Quota Claude — fenetre en cours",
        subtitle=f"{f0:%H:%M} → {fin:%H:%M} UTC · reset {RESET_H:02d}:{RESET_M:02d}",
        hero=(f"{pct:.0f}", "% du quota"),
        footer=f"{cumul:.0f} USD de consommation estimee · plafond cale sur le pic observe ({pic:.0f} USD) · agents de ce VPS seulement")
    ax.plot([0] + xs, [0] + ys, color=SERIES[0], lw=2)
    ax.fill_between([0] + xs, 0, [0] + ys, color=SERIES[0], alpha=.15)
    ax.axhline(100, color=SERIES[4], lw=1.2, ls='--')
    ax.text(DUREE, 101, "plafond", color=SERIES[4], fontsize=8, ha='right', va='bottom')
    ax.axvline(ecoule, color=INK2, lw=1, ls=':')
    ax.set_xlim(0, DUREE)
    ax.set_ylim(0, max(110, pct * 1.25))
    ax.set_xticks(range(DUREE + 1))
    ax.set_xticklabels([f"{(f0 + dt.timedelta(hours=h)):%H:%M}" for h in range(DUREE + 1)])
    ax.set_ylabel("% du quota")
    finish(fig, "quota-fenetre")

    print(f"fenetre {f0:%Y-%m-%d %H:%M} → {fin:%H:%M} UTC · {ecoule:.1f} h ecoulees")
    print(f"{pct:.1f} %  (${cumul:.2f} / ${pic:.2f})  ·  {sum(1 for t,_ in appels if fenetre(t)==f0)} requetes")


if __name__ == '__main__':
    main()
