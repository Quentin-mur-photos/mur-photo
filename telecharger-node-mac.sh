#!/bin/bash
# Télécharge Node.js (version portable) dans le dossier « node-mac », avec vérification de l'empreinte.
cd "$(dirname "$0")" || exit 1
ARCH="$(uname -m)"
case "$ARCH" in
  arm64) NA="arm64" ;;
  x86_64) NA="x64" ;;
  *) echo " Processeur non pris en charge : $ARCH"; exit 1 ;;
esac
BASE="https://nodejs.org/dist/latest-v22.x"
echo " Recherche de la dernière version de Node.js..."
SUMS="$(curl -fsSL "$BASE/SHASUMS256.txt")" || { echo " Échec : pas d'accès à internet ?"; exit 1; }
LINE="$(echo "$SUMS" | grep "node-v[0-9.]*-darwin-$NA\.tar\.gz\$" | head -1)"
[ -n "$LINE" ] || { echo " Version Mac introuvable."; exit 1; }
HASH="$(echo "$LINE" | awk '{print $1}')"
NAME="$(echo "$LINE" | awk '{print $2}')"
TMP="$(mktemp -d)"
echo " Téléchargement de $NAME (environ 45 Mo)..."
curl -fSL --progress-bar -o "$TMP/$NAME" "$BASE/$NAME" || { echo " Échec du téléchargement."; rm -rf "$TMP"; exit 1; }
REAL="$(shasum -a 256 "$TMP/$NAME" | awk '{print $1}')"
if [ "$REAL" != "$HASH" ]; then echo " Fichier corrompu (empreinte différente)."; rm -rf "$TMP"; exit 1; fi
tar -xzf "$TMP/$NAME" -C "$TMP" || { echo " Échec de l'extraction."; rm -rf "$TMP"; exit 1; }
rm -rf node-mac
mv "$TMP"/node-v*-darwin-"$NA" node-mac || { echo " Échec de l'installation."; rm -rf "$TMP"; exit 1; }
rm -rf "$TMP"
echo " Node.js installé dans le dossier node-mac."
