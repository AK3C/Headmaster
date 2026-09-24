#!/bin/sh
# LE CERTIFICAT DU SALON, RECOPIE LA OU IL PEUT LE LIRE.
#
# `/etc/letsencrypt/live/` est en 0700 root : le salon tourne en `ubuntu` et n'y a pas
# acces. Plutot que de lui donner des droits sur /etc, on depose une copie dans son
# etat, a lui, et on le relance. Ce script est appele par certbot a CHAQUE
# renouvellement (tous les 60 jours) : sans lui, le certificat se renouvellerait sans
# que le salon ne le voie jamais, et l'ami tomberait sur un avertissement au bout de
# trois mois.
NOM=vps-c4b96519.vps.ovh.net
DEST=/home/ubuntu/.claude/phone_director/certs-duo
mkdir -p "$DEST"
cp -L "/etc/letsencrypt/live/$NOM/fullchain.pem" "$DEST/cert.pem"
cp -L "/etc/letsencrypt/live/$NOM/privkey.pem" "$DEST/key.pem"
chown ubuntu:ubuntu "$DEST/cert.pem" "$DEST/key.pem"
chmod 600 "$DEST/key.pem"
chmod 644 "$DEST/cert.pem"
systemctl restart duo.service 2>/dev/null || true
