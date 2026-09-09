#!/usr/bin/env bash
# phone_director — installation sur un Ubuntu nu (teste sur 24.04, VPS OVH).
#
# A lancer DEPUIS LE MAC, une fois que la cle SSH est posee :
#     ./install.sh ubuntu@<ip>
#
# Le script est idempotent : le relancer ne casse rien, il saute ce qui est deja la.
# Il ne pose NI le jeton Claude NI les identifiants git — ce sont des secrets, ils
# passent par les deux commandes rappelees a la fin, qui ne les affichent jamais.

set -euo pipefail
CIBLE="${1:?usage: ./install.sh ubuntu@<ip>}"
ICI="$(cd "$(dirname "$0")" && pwd)"

echo "== 1/6  durcissement SSH + mises a jour automatiques"
ssh "$CIBLE" 'sudo bash -s' <<'EOF'
set -e
export DEBIAN_FRONTEND=noninteractive
# sshd garde la PREMIERE valeur lue et cloud-init pose un 50-*.conf qui autorise le
# mot de passe : il faut passer DEVANT lui, d'ou le 01-.
cat > /etc/ssh/sshd_config.d/01-pd.conf <<'C'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
C
systemctl reload ssh
apt-get update -qq
apt-get install -y -qq unattended-upgrades >/dev/null
dpkg-reconfigure -f noninteractive unattended-upgrades >/dev/null 2>&1 || true
EOF

echo "== 2/6  paquets + Node 22"
ssh "$CIBLE" 'sudo bash -s' <<'EOF'
set -e
export DEBIAN_FRONTEND=noninteractive
apt-get install -y -qq git tmux curl python3-venv python3-pip ripgrep jq >/dev/null
# les depots d'Ubuntu 24.04 s'arretent a Node 18
command -v node >/dev/null || {
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null 2>&1
  apt-get install -y -qq nodejs >/dev/null
}
node -v
EOF

echo "== 3/6  Claude Code + Tailscale"
ssh "$CIBLE" 'bash -s' <<'EOF'
set -e
export PATH="$HOME/.local/bin:$PATH"
command -v claude >/dev/null || curl -fsSL https://claude.ai/install.sh | bash >/dev/null 2>&1
grep -q '.local/bin' ~/.bashrc || echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc
command -v tailscale >/dev/null || curl -fsSL https://tailscale.com/install.sh | sudo bash >/dev/null 2>&1
sudo systemctl enable --now tailscaled >/dev/null 2>&1
# Sans ca, `tailscale cert` refuse de repondre a un non-root, le serveur retombe sur
# l'auto-signe, Safari alerte — et une alerte de certificat COUPE LE MICRO sur iOS.
sudo tailscale set --operator="$USER" 2>/dev/null || true
echo "claude $(claude --version) · tailscale $(tailscale version | head -1)"
EOF

echo "== 4/6  envoi du code"
tar czf - -C "$(dirname "$ICI")" --exclude='__pycache__' --exclude='.DS_Store' \
  "$(basename "$ICI")" | ssh "$CIBLE" 'tar xzf - -C ~'

echo "== 5/6  venv matplotlib (pd_chart)"
ssh "$CIBLE" 'bash -s' <<'EOF'
set -e
[ -d ~/.venv ] || python3 -m venv ~/.venv
~/.venv/bin/pip install -q --upgrade pip matplotlib >/dev/null 2>&1
~/.venv/bin/python -c "import matplotlib; print('matplotlib', matplotlib.__version__)"
mkdir -p ~/projects
EOF

echo "== 6/6  service systemd"
ssh "$CIBLE" 'sudo bash -s' <<'EOF'
set -e
cat > /etc/systemd/system/pd.service <<'U'
[Unit]
Description=phone_director (cloud)
After=network-online.target tailscaled.service
Wants=network-online.target

[Service]
Type=simple
User=ubuntu
WorkingDirectory=/home/ubuntu/pd-cloud
# le jeton d'abonnement : c'est lui qui evite la facturation a l'API
EnvironmentFile=/home/ubuntu/.pd-env
Environment=PATH=/home/ubuntu/.local/bin:/usr/local/bin:/usr/bin:/bin
Environment=PD_PYTHON=/home/ubuntu/.venv/bin/python
ExecStart=/usr/bin/node /home/ubuntu/pd-cloud/server.js --cwd /home/ubuntu/projects
# le rechargement a chaud sort en 75 : systemd remplace bin/run.sh
Restart=always
RestartSec=2

[Install]
WantedBy=multi-user.target
U
systemctl daemon-reload
systemctl enable pd >/dev/null 2>&1
EOF

cat <<TXT

  Installe. Il reste deux secrets a poser — aucun ne s'affiche :

  1. le jeton d'abonnement Claude (sinon c'est l'API qui est facturee)
       claude setup-token            # sur le Mac, puis copier le jeton
       pbpaste | tr -d '\r\n' | ssh $CIBLE \\
         "umask 077; { printf 'CLAUDE_CODE_OAUTH_TOKEN='; cat; echo; } > ~/.pd-env"

  2. l'acces git, pour que les agents clonent et poussent en ton nom
       gh auth token | ssh $CIBLE \\
         "umask 077; { printf 'https://<user>:'; cat | tr -d '\r\n'; printf '@github.com\n'; } > ~/.git-credentials
          git config --global credential.helper store"

  Puis :  ssh $CIBLE 'sudo tailscale up --hostname=pd-cloud'   (ouvrir l'URL affichee)
          ssh $CIBLE 'sudo systemctl start pd'
          ssh $CIBLE 'journalctl -u pd -n 20 --no-pager -o cat'

TXT
