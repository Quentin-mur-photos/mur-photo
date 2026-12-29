#!/bin/bash
# Mur photo - mode Internet (les invités n'ont pas besoin du Wi-Fi du Mac). Équivalent de start-internet.bat.
# Ce script : télécharge cloudflared si besoin, lance le serveur et le tunnel,
# met l'adresse publique dans le QR code, puis ouvre le mur et l'administration.
cd "$(dirname "$0")" || exit 1
HERE="$(pwd)"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
xattr -dr com.apple.quarantine . 2>/dev/null
PORT=3000
LOGDIR="${TMPDIR:-/tmp}"
SRVLOG="$LOGDIR/murphoto-server.log"
TPIDFILE="$LOGDIR/murphoto-tunnel.pid"
clear
echo ""
echo "  🌐  Mur photo - mode Internet"
echo ""

fail() { echo ""; echo " $1"; echo ""; read -r -p " Appuyez sur Entrée pour fermer..." _; exit 1; }

# --- Node.js (portable dans node-mac, sinon installé) ---
NODE=""
if [ -x "$HERE/node-mac/bin/node" ]; then NODE="$HERE/node-mac/bin/node"
elif command -v node >/dev/null 2>&1; then NODE="$(command -v node)"
fi
if [ -z "$NODE" ]; then
  echo " Node.js est introuvable : téléchargement automatique..."
  bash "$HERE/telecharger-node-mac.sh"
  [ -x "$HERE/node-mac/bin/node" ] && NODE="$HERE/node-mac/bin/node"
fi
[ -n "$NODE" ] || fail "Impossible d'obtenir Node.js. Installez-le depuis https://nodejs.org (bouton LTS), puis relancez."
[ -f "$HERE/server.js" ] || fail "server.js est introuvable : dézippez le dossier avant de lancer ce fichier."

# --- cloudflared (téléchargé une seule fois) ---
CF="$HERE/cloudflared"
if [ ! -x "$CF" ]; then
  if command -v cloudflared >/dev/null 2>&1; then
    CF="$(command -v cloudflared)"
  else
    case "$(uname -m)" in arm64) CA="arm64" ;; *) CA="amd64" ;; esac
    echo " Téléchargement de cloudflared (une seule fois)..."
    TMP="$(mktemp -d)"
    if curl -fSL --progress-bar -o "$TMP/cf.tgz" "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-$CA.tgz" \
       && tar -xzf "$TMP/cf.tgz" -C "$TMP" && [ -f "$TMP/cloudflared" ]; then
      mv "$TMP/cloudflared" "$HERE/cloudflared"; chmod +x "$HERE/cloudflared"
      xattr -d com.apple.quarantine "$HERE/cloudflared" 2>/dev/null
      rm -rf "$TMP"
    else
      rm -rf "$TMP"
      fail "Échec du téléchargement de cloudflared. Vérifiez la connexion internet du Mac, ou installez-le avec Homebrew : brew install cloudflared"
    fi
  fi
fi

# --- Mise à jour automatique (si un dépôt est configuré) ---
[ -f "$HERE/update.js" ] && "$NODE" "$HERE/update.js" --auto

server_ok() { curl -fs -m 2 "http://127.0.0.1:$PORT/api/info" >/dev/null 2>&1; }
SRVPID=""
start_server() {
  "$NODE" "$HERE/server.js" >"$SRVLOG" 2>&1 &
  SRVPID=$!
  for _ in $(seq 1 60); do server_ok && return 0; kill -0 "$SRVPID" 2>/dev/null || break; sleep 0.5; done
  server_ok
}
if ! server_ok; then
  start_server || { echo " Le serveur ne démarre pas."; echo " Node utilisé : $NODE"; echo " --- $SRVLOG ---"; head -15 "$SRVLOG"; fail "Corrigez le problème ci-dessus puis relancez."; }
fi

# --- Tunnel ---
# Option : tunnel à adresse FIXE (compte Cloudflare + nom de domaine). Mettez le jeton dans
# tunnel-token.txt et l'adresse (https://...) dans tunnel-url.txt : le QR code ne change plus jamais.
FIXED=0
[ -f "$HERE/tunnel-token.txt" ] && [ -f "$HERE/tunnel-url.txt" ] && FIXED=1
TPID=""
PUBLIC=""
stop_tunnel() {
  [ -n "$TPID" ] && kill "$TPID" 2>/dev/null
  if [ -f "$TPIDFILE" ]; then kill "$(cat "$TPIDFILE")" 2>/dev/null; rm -f "$TPIDFILE"; fi
}
start_tunnel() {
  # Ferme un ancien tunnel resté ouvert (fenêtre fermée sans appuyer sur Entrée)
  if [ -f "$TPIDFILE" ]; then kill "$(cat "$TPIDFILE")" 2>/dev/null; rm -f "$TPIDFILE"; fi
  sleep 0.5
  TLOG="$LOGDIR/murphoto-tunnel-$$.log"; : > "$TLOG"
  PUBLIC=""
  if [ "$FIXED" = "1" ]; then
    "$CF" tunnel --no-autoupdate run --token "$(tr -d ' \r\n' < "$HERE/tunnel-token.txt")" >"$TLOG" 2>&1 &
    TPID=$!; echo "$TPID" > "$TPIDFILE"
    sleep 4
    kill -0 "$TPID" 2>/dev/null || return 1
    PUBLIC="$(tr -d ' \r\n' < "$HERE/tunnel-url.txt" | sed 's#/*$##')"
  else
    "$CF" tunnel --url "http://127.0.0.1:$PORT" --no-autoupdate >"$TLOG" 2>&1 &
    TPID=$!; echo "$TPID" > "$TPIDFILE"
    for _ in $(seq 1 60); do
      sleep 1
      kill -0 "$TPID" 2>/dev/null || break
      PUBLIC="$(grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' "$TLOG" | head -1)"
      [ -n "$PUBLIC" ] && break
    done
  fi
  [ -n "$PUBLIC" ]
}
set_public() {   # $1 = adresse publique (vide pour l'effacer)
  curl -fs -m 5 -X POST -H 'Content-Type: application/json' -d "{\"publicUrl\":\"$1\"}" "http://127.0.0.1:$PORT/api/admin/settings" >/dev/null 2>&1
}
cleanup() {
  set_public ""
  stop_tunnel
  [ -n "$SRVPID" ] && kill "$SRVPID" 2>/dev/null
}
trap cleanup EXIT
trap 'exit 0' INT TERM HUP

echo " Création du tunnel (quelques secondes)..."
start_tunnel || fail "Impossible d'obtenir une adresse Internet (Mac sans internet ?)."
set_public "$PUBLIC"

echo ""
echo " ============================================"
echo "  MUR PHOTO EN LIGNE"
echo "  Adresse invités : $PUBLIC"
echo " ============================================"
echo ""
echo " Le QR code du mur pointe maintenant vers cette adresse."
echo " ATTENTION : changez le code PIN dans l'administration (1234 par défaut) :"
echo " sinon l'administration est refusée depuis un téléphone."
echo " Page du QR code à imprimer : http://127.0.0.1:$PORT/qr"
echo ""
open "http://127.0.0.1:$PORT/wall" >/dev/null 2>&1
open "http://127.0.0.1:$PORT/admin" >/dev/null 2>&1

echo " Appuyez sur Entrée pour tout arrêter. (Le serveur et le tunnel sont surveillés et relancés automatiquement.)"
FAILS=0
while true; do
  IFS= read -r -s -n 1 -t 5 KEY
  RC=$?
  if [ $RC -eq 0 ] && [ -z "$KEY" ]; then break; fi
  if [ $RC -ne 0 ] && [ $RC -le 128 ]; then sleep 5; fi
  # Serveur : relance s'il ne répond plus
  if server_ok; then FAILS=0; else
    FAILS=$((FAILS + 1))
    if [ $FAILS -ge 2 ]; then
      echo " Serveur arrêté : relance..."
      [ -n "$SRVPID" ] && kill "$SRVPID" 2>/dev/null
      start_server && set_public "$PUBLIC"
      FAILS=0
    fi
  fi
  # Tunnel : relance s'il s'est coupé (l'adresse peut alors changer : le QR du mur se met à jour)
  if ! kill -0 "$TPID" 2>/dev/null; then
    echo " Tunnel coupé : relance..."
    if start_tunnel; then set_public "$PUBLIC"; echo "  Nouvelle adresse invités : $PUBLIC"; fi
  fi
done
