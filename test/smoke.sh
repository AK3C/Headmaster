#!/bin/bash
# phone_director — verification de bout en bout, sans toucher aux agents en cours.
# Cree un agent jetable en lecture seule, lui parle, verifie, le supprime.
set -uo pipefail

STATE_DIR="$HOME/.claude/phone_director"
SRV="$STATE_DIR/server.json"
SKILL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP="${TMPDIR:-/tmp}/pd-smoke-$$"
mkdir -p "$TMP"
ok=0; ko=0
check() { if [ "$2" = "$3" ]; then echo "  OK   $1"; ok=$((ok+1)); else echo "  ECHEC $1 (attendu '$3', obtenu '$2')"; ko=$((ko+1)); fi; }

[ -f "$SRV" ] || { echo "serveur arrete — lance 'pd start' d'abord"; exit 1; }
URL=$(python3 -c "import json;print(json.load(open('$SRV'))['url'].rstrip('/'))")

echo "1. interface"
check "page servie"     "$(curl -sk -o /dev/null -w '%{http_code}' "$URL/")" "200"
check "icone"           "$(curl -sk -o /dev/null -w '%{http_code}' "$URL/icon.png")" "200"
check "manifest"        "$(curl -sk -o /dev/null -w '%{http_code}' "$URL/manifest.webmanifest")" "200"
check "etat"            "$(curl -sk -o /dev/null -w '%{http_code}' "$URL/api/state")" "200"

echo "2. logique de l'interface"
node "$SKILL_DIR/test/ui.js" > "$TMP/ui.log" 2>&1
check "403 controles"   "$(grep -c ' OK$' "$TMP/ui.log")" "403"

# La mise en page, dans un vrai navigateur : `ui.js` ne peut pas la voir. Le controle
# passe si aucun navigateur n'est installe (le banc le dit et sort en 0) — voir
# test/layout.js.
echo "2 bis. mise en page (navigateur)"
node "$SKILL_DIR/test/layout.js" > "$TMP/layout.log" 2>&1
check "aucun KO"        "$(grep -c ' KO$' "$TMP/layout.log")" "0"

# Le carnet : la vraie page, un vrai navigateur, un serveur jetable. Passe aussi si
# aucun navigateur n'est installe — voir test/carnet.js.
echo "2 ter. le carnet (navigateur)"
node "$SKILL_DIR/test/carnet.js" > "$TMP/carnet.log" 2>&1
check "aucun KO"        "$(grep -c ' KO$' "$TMP/carnet.log")" "0"

echo "3. garde-fou des autorisations"
node "$SKILL_DIR/test/hook-ask.js" > "$TMP/hook.log" 2>&1
# on ne compte que les controles NUMEROTES : la derniere ligne du banc ('31 controles
# OK') finit elle aussi par OK, et elle faussait le total d'une unite depuis toujours
check "31 controles"    "$(grep -cE '^[0-9]+\. .* OK$' "$TMP/hook.log")" "31"

# LA PROGRESSION DU DONJON : un seul fichier pour l'arcade et pour le jeu a deux. La page
# le lit par cette route, le salon lit le meme fichier sur le disque — et si la route
# tombe, les deux jeux se remettent silencieusement a jouer chacun sa progression. On ne
# fait qu'un GET : ecrire ici toucherait la vraie partie d'Antoine.
echo "3 bis. progression partagee du donjon"
check "sauvegarde servie" "$(curl -sk -o /dev/null -w '%{http_code}' "$URL/api/dj/sauve")" "200"
check "elle porte un palier" "$(curl -sk "$URL/api/dj/sauve" | python3 -c "import sys,json;print(1 if json.load(sys.stdin).get('palier',0)>0 else 0)")" "1"

echo "4. helper graphique"
PY=$(python3 -c "import json;print(json.load(open('$SRV'))['cwd'])")/.venv/bin/python
[ -x "$PY" ] || PY=python3
# PHONE_DIRECTOR_AGENT_ID est retire : lance depuis un agent, `pd test` heriterait de son
# identite et ses deux graphes d'essai remonteraient dans SA conversation.
env -u PHONE_DIRECTOR_AGENT_ID PYTHONPATH="$SKILL_DIR/lib" "$PY" - "$TMP" <<'PY' > "$TMP/chart.log" 2>&1
import sys
from pd_chart import figure, bars, grouped_bars, finish
f, a = figure(title="smoke", subtitle="s", hero=(3, "unites"), footer="f")
bars(a, [0, 3, 1], labels=["a", "b", "c"], ylabel="n")
p = finish(f, "smoke-simple")
f, a = figure(title="smoke", hero=(4, "unites"))
grouped_bars(a, {"x": [1, 2], "y": [2, 0]}, labels=["l1", "l2"])
finish(f, "smoke-groupe")
PY
check "2 graphes rendus" "$(grep -c 'charts/' "$TMP/chart.log")" "2"

echo "5. agent jetable (lecture seule)"
ID=$(curl -sk -X POST "$URL/api/agents" -H 'content-type: application/json' \
  -d "{\"name\":\"smoke\",\"model\":\"haiku\",\"permissionMode\":\"plan\",\"cwd\":\"$TMP\",\"window\":false}" \
  | python3 -c "import sys,json;print(json.load(sys.stdin).get('id',''))")
check "agent cree"      "$([ -n "$ID" ] && echo oui || echo non)" "oui"
if [ -n "$ID" ]; then
  curl -sk -X POST "$URL/api/prompt" -H 'content-type: application/json' \
    -d "{\"text\":\"Reponds exactement: TEST\",\"targets\":[\"$ID\"]}" >/dev/null
  for _ in $(seq 1 20); do
    sleep 3
    T=$(curl -sk "$URL/api/state" | python3 -c "
import sys,json
a=[x for x in json.load(sys.stdin)['agents'] if x['id']=='$ID']
print(a[0]['turns'] if a else 0)")
    [ "$T" != "0" ] && break
  done
  check "un tour repondu" "$T" "1"
  R=$(curl -sk "$URL/api/agents/$ID/log?n=4" | python3 -c "
import sys,json
print('oui' if any('TEST' in str(e.get('text','')) for e in json.load(sys.stdin)['events']) else 'non')")
  check "reponse attendue" "$R" "oui"
  curl -sk -X POST "$URL/api/agents/$ID/delete" -H 'content-type: application/json' -d '{}' >/dev/null
  sleep 1
  G=$(curl -sk "$URL/api/state" | python3 -c "
import sys,json
print('non' if any(a['id']=='$ID' for a in json.load(sys.stdin)['agents']) else 'oui')")
  check "agent supprime" "$G" "oui"
fi

rm -rf "$TMP"
echo
echo "$ok reussite(s), $ko echec(s)"
[ "$ko" = "0" ]
