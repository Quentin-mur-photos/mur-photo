#!/bin/bash
# Mur photo - menu des mises à jour. Équivalent de mises-a-jour.bat.
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
NODE="node"
[ -x "./node-mac/bin/node" ] && NODE="./node-mac/bin/node"
while true; do
  clear
  echo ""
  "$NODE" update.js --status
  echo ""
  echo " 1. Vérifier et installer les mises à jour maintenant"
  echo " 2. Revenir à la version précédente (en cas de problème)"
  echo " 3. Activer / désactiver les mises à jour automatiques (figer la version)"
  echo " 4. Définir le dépôt GitHub (ex : pseudo/mur-photo)"
  echo " 5. Quitter"
  echo ""
  read -r -p " Votre choix : " C
  case "$C" in
    1) "$NODE" update.js --check; read -r -p " Entrée pour continuer..." _ ;;
    2) "$NODE" update.js --rollback; read -r -p " Entrée pour continuer..." _ ;;
    3) "$NODE" update.js --toggle; read -r -p " Entrée pour continuer..." _ ;;
    4) read -r -p " Dépôt GitHub : " R; "$NODE" update.js --repo "$R"; read -r -p " Entrée pour continuer..." _ ;;
    5) exit 0 ;;
  esac
done
