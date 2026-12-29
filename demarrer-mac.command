#!/bin/bash
# Mur photo - lancement normal (réseau local). Équivalent de start.bat.
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
# Retire le blocage « fichier téléchargé » de macOS sur le dossier du logiciel
xattr -dr com.apple.quarantine . 2>/dev/null
clear
echo ""
echo "  🎉  Mur photo"
echo ""

NODE=""
if [ -x "./node-mac/bin/node" ]; then NODE="./node-mac/bin/node"
elif command -v node >/dev/null 2>&1; then NODE="$(command -v node)"
fi
if [ -z "$NODE" ]; then
  echo " Node.js est introuvable : téléchargement automatique..."
  bash ./telecharger-node-mac.sh
  [ -x "./node-mac/bin/node" ] && NODE="./node-mac/bin/node"
fi
if [ -z "$NODE" ]; then
  echo ""
  echo " Impossible d'obtenir Node.js. Installez-le depuis https://nodejs.org (bouton LTS),"
  echo " puis relancez ce fichier."
  echo ""
  read -r -p " Appuyez sur Entrée pour fermer..." _
  exit 1
fi

[ -f update.js ] && "$NODE" update.js --auto

( sleep 3; open "http://localhost:3000/wall"; open "http://localhost:3000/admin" ) >/dev/null 2>&1 &

# Le serveur redémarre tout seul s'il s'arrête de façon imprévue (Ctrl+C ou fermer la fenêtre pour quitter)
RUNS=0
while true; do
  RUNS=$((RUNS + 1))
  "$NODE" server.js
  CODE=$?
  if [ $CODE -eq 0 ] || [ $CODE -eq 130 ] || [ $CODE -eq 143 ]; then break; fi
  if [ $RUNS -ge 12 ]; then
    echo ""
    echo " Le serveur n'arrête pas de s'arrêter : vérifiez le message ci-dessus."
    read -r -p " Appuyez sur Entrée pour fermer..." _
    exit 1
  fi
  echo ""
  echo " Le serveur s'est arrêté (code $CODE). Redémarrage dans 3 secondes... (Ctrl+C pour quitter)"
  sleep 3
done
