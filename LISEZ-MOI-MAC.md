# Mur photo sur Mac

Le logiciel fonctionne aussi sur macOS (processeur Apple ou Intel). Les fichiers de lancement
pour Mac se terminent par `.command` : un double-clic les ouvre dans le Terminal.

> Cette version Mac a été testée avec de fausses commandes d'impression et un faux tunnel, mais jamais sur un vrai Mac.
> Fais un essai complet (téléphone, impression, tunnel) avant l'événement.

## Premier lancement

1. Dézippe le dossier `mur-photo` (double-clic sur le zip), puis place-le où tu veux (Bureau, Documents…).
2. Fais un **clic droit** sur `demarrer-mac.command` → **Ouvrir** → **Ouvrir**.
   Cette étape n'est nécessaire qu'une fois : macOS demande confirmation pour les fichiers téléchargés.
3. Si Node.js n'est pas installé, le fichier le télécharge tout seul (environ 45 Mo) dans le dossier `node-mac`.
   Tu peux aussi installer Node.js toi-même depuis https://nodejs.org (bouton LTS).
4. Le mur et l'administration s'ouvrent dans ton navigateur. Mets le mur en plein écran sur le vidéoprojecteur (touche `F`).
5. Au premier lancement, macOS peut demander « Voulez-vous autoriser node à accepter les connexions réseau entrantes ? » : réponds **Autoriser**.

**Si rien ne se passe ou si macOS refuse le fichier** : ouvre l'application Terminal, tape `cd ` (avec une espace), glisse le dossier `mur-photo` dans la fenêtre, appuie sur Entrée, puis tape :

    chmod +x *.command *.sh
    bash demarrer-mac.command

Pour arrêter : `Ctrl + C` dans la fenêtre du Terminal (ou ferme-la).

## Les fichiers

| Fichier | Rôle (équivalent Windows) |
|---|---|
| `demarrer-mac.command` | Lancement normal, réseau local (`start.bat`) |
| `demarrer-internet-mac.command` | Mode Internet avec tunnel : les invités n'ont pas besoin de ton Wi-Fi (`start-internet.bat`) |
| `mises-a-jour-mac.command` | Menu des mises à jour : vérifier, revenir en arrière, figer la version (`mises-a-jour.bat`) |

Le mode Internet télécharge `cloudflared` la première fois. S'il échoue, installe-le avec Homebrew (`brew install cloudflared`) : le fichier le trouvera tout seul.
Comme sous Windows, change le code PIN `1234` dans l'administration avant de t'en servir.

## Impression sur la DNP DS620

1. Installe le pilote **DNP DS620 pour Mac** (site du fabricant), branche l'imprimante, puis ajoute-la dans
   *Réglages Système → Imprimantes et scanners*. Imprime une page de test depuis une autre application.
2. Dans l'administration, onglet **Impression**, clique sur **Détecter**, choisis la DS620 et le format 10×15
   (selon le pilote, il s'appelle `w288h432`, `4x6` ou semblable), puis lance l'impression de test.
3. Si le tirage est décalé ou entouré de marges, essaie un autre format dans la liste, ou dis-moi ce que tu vois.

## Ce qui est automatique sur Mac

- **Pas de mise en veille** tant que le mur tourne (commande `caffeinate` de macOS). Sur un MacBook, laisse-le branché.
- **Redémarrage automatique** du serveur s'il plante (et du tunnel en mode Internet).
- **Bouton « Ouvrir le dossier »** de la galerie en ligne : il ouvre le dossier dans le Finder.

## Ce qui est différent de Windows

- Pas de raccourcis sur le Bureau : glisse `demarrer-mac.command` dans le Dock si tu veux un accès rapide.
- Les mises à jour automatiques remplacent les fichiers du logiciel, mais jamais les fichiers de lancement (`.command`, `.sh`).
  Si un correctif les concerne, remplace-les à la main avec le nouveau zip.
