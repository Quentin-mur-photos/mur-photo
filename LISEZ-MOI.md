# Mur photo interactif

Les invités scannent un QR code, envoient leurs photos depuis leur téléphone, et elles apparaissent sur le mur projeté. Aucune application à installer pour les invités, aucune dépendance à installer sur le PC (hors Node.js).

## Installation (une seule fois)

1. Copier ce dossier `mur-photo` n'importe où sur le PC Windows.
2. Fournir Node.js, au choix :
   - **Sans installation (portable)** : sur https://nodejs.org/en/download choisir *Windows Binary (.zip)*, ouvrir le zip et copier **`node.exe`** dans le dossier `mur-photo`, à côté de `start.bat`. Cela marche aussi depuis une clé USB.
   - **Automatique** : si Node.js est introuvable, `start.bat` télécharge tout seul `node.exe` (environ 30 Mo, avec vérification) à côté du logiciel. Il suffit que le PC ait internet la première fois.
   - **Ou installer** Node.js (version LTS) avec l'installateur.

## Lancer

Double-cliquer sur **`start.bat`**. Deux onglets s'ouvrent :

- **Le mur** (`/wall`) : à mettre en plein écran sur le vidéoprojecteur (double-clic ou touche `F`).
- **L'administration** (`/admin`) : à garder sur l'écran du PC (ou sur ton téléphone, avec le PIN).

Au premier lancement, Windows demande d'autoriser Node.js dans le pare-feu : **autoriser** (réseaux privés *et* publics).

## Le réseau Wi-Fi

Les téléphones et le PC doivent être sur le même réseau. Trois solutions, de la plus sûre à la moins sûre :

1. **Un petit routeur Wi-Fi** (type routeur de voyage) branché en Ethernet au PC, ou le Wi-Fi du lieu si les appareils peuvent communiquer entre eux. C'est la solution la plus fiable.
2. **Le point d'accès mobile de Windows** : Paramètres → Réseau et Internet → Point d'accès mobile. Les téléphones se connectent au PC ; l'adresse est en général `192.168.137.1` (détectée automatiquement). Selon les cartes Wi-Fi, il peut exiger une connexion à partager : **à tester avant le jour J**.
3. Le partage de connexion d'un téléphone, auquel se connectent le PC et les invités.

Si le QR code affiche la mauvaise adresse, choisis la bonne dans l'administration (« Adresse donnée aux invités »).

## Sans Wi-Fi commun : mode Internet

Double-cliquer sur **`start-internet.bat`** à la place de `start.bat`. Le PC doit avoir internet. Le script télécharge `cloudflared` (une fois), lance le serveur et un tunnel gratuit, et met l'adresse publique dans le QR code. Les invités peuvent alors envoyer leurs photos en 4G/5G, sans se connecter au Wi-Fi du PC. L'adresse change à chaque lancement. Entrée dans la fenêtre = arrêt. **Change le PIN** avant d'utiliser ce mode.

## Mises à jour automatiques

Au lancement (`start.bat` ou `start-internet.bat`), le logiciel compare sa version à celle du dépôt GitHub et propose d'installer les nouveautés (installation automatique après 10 s). Il garde tes photos et tes réglages, et sauvegarde la version précédente.

Double-clique sur **`mises-a-jour.bat`** pour : vérifier maintenant, **revenir à la version précédente**, **figer la version** (à faire la veille d'un événement) ou définir le dépôt. Les fichiers de lancement (`.bat`, `.ps1`) ne sont jamais mis à jour automatiquement.

## Administration

- **Validation** : avec la modération activée, chaque photo arrive dans « À valider ». Un clic pour l'afficher ou la refuser. « Tout valider » existe aussi.
- **Thèmes** : Polaroïds, Diaporama, Mosaïque, Fête, 🍋 Dolce Vita (étendage italien et citrons), Rebond, Pluie de photos, Pellicule, Voyage spatial, BD pop-art, 🌀 Pot-pourri (les photos se mélangent puis forment des cœurs, étoiles, smileys, spirales, fleurs…). Changement en direct, sans recharger le mur.
- **Animation d'arrivée personnalisable** (section « 🎬 Animation d'arrivée d'une photo » des réglages) : effet de fête (confettis, explosion ou pluie d'emojis, cœurs, neige, feux d'artifice, surprise ou aucun), tes propres emojis, 12 façons d'arriver à cocher, 6 façons de repartir, durée en grand, bandeau personnalisé (`{prenom}` = prénom de l'invité), autocollants et chapeaux au choix. Le bouton **▶ Tester sur le mur** rejoue l'animation avec une photo existante.
- **Réglages** : titre, sous-titre, durée d'affichage, QR code (taille, lien affiché ou non, position : en bas à droite, en bas à gauche ou en haut à droite), prénoms, PIN.
- **Export** : bouton « Exporter les photos (ZIP) » pour tout récupérer en fin de soirée.

Depuis un autre appareil que le PC, l'administration demande le **PIN** (par défaut `1234`, à changer dans les réglages).

## Cadres photo (templates)

Dans l'administration, section **🖼️ Cadres photo** : ajoute une image de cadre (idéalement un **PNG avec des trous transparents** : les zones sont alors détectées toutes seules ; sinon tu dessines les rectangles à la main). Les invités voient alors un bouton **🖼️ Cadres** sur leur téléphone : ils choisissent un cadre, touchent chaque zone pour y mettre une photo (glisser pour recadrer), puis envoient. Le résultat arrive sur le mur comme une photo normale (avec modération si elle est activée).

## Thème Pot-pourri

Chaque photo n'apparaît qu'une seule fois. Quand une nouvelle photo est validée, tout se mélange puis se réorganise automatiquement en une nouvelle forme.

## Vidéos (10 secondes maximum)

Dans l'administration, l'interrupteur **🎥 Autoriser les vidéos** ajoute un bouton « 🎥 Vidéo » sur la page des invités (désactivé par défaut). L'invité filme avec son téléphone ou choisit une vidéo existante ; au-delà de 10 secondes ou de 60 Mo, elle est refusée. Quand le site est en HTTPS (mode Internet), il peut aussi filmer directement dans la page avec un compte à rebours qui s'arrête à 10 s.

Une vidéo suit la même modération que les photos. Sur le mur, elle apparaît d'abord en grand et se lance toute seule, puis elle n'est plus rejouée : seule son image fixe défile ensuite dans les thèmes (l'option **🔁 Rejouer les vidéos à chaque tour** de l'administration permet de la relancer en grand à chaque tour). **🔊 Son des vidéos** coupe ou active le son (le navigateur peut le bloquer tant que tu n'as pas cliqué une fois sur le mur : double-clic pour le plein écran suffit). Si le navigateur du PC ne sait pas lire une vidéo (certaines vidéos iPhone en HEVC), l'image fixe est affichée à la place. L'export ZIP contient les vidéos.

## Fiabilité le jour J
- **Redémarrage automatique** : si le serveur plante, `start.bat` le relance au bout de 3 secondes (le mode Internet surveille aussi le tunnel et le relance).
- **Pas de mise en veille** : tant que le logiciel tourne, Windows ne met plus l'écran ni le PC en veille (option désactivable dans l'administration).
- **Sauvegarde** : dans l'administration, indique un dossier (clé USB, autre disque) : chaque photo ou vidéo (en qualité d'origine, sans les miniatures) y est copiée au fur et à mesure et numérotée dans l'ordre d'envoi : `1.jpg`, `2.jpg`, `3.jpg`… Le fichier `state.json` garde le prénom et le commentaire de chaque numéro. Les anciens fichiers à nom aléatoire déjà présents dans le dossier ne sont pas supprimés : tu peux les effacer. L'export ZIP et l'album utilisent aussi ce numéro (`12_Léa.jpg`).
- **Code PIN** : tant qu'il vaut `1234`, l'administration est refusée depuis un téléphone ou en mode Internet. Après 6 erreurs de PIN, l'accès est bloqué 10 minutes.
- **Raccourcis** : `creer-raccourcis.bat` ajoute « Mur photo » et « Mur photo (Internet) » sur le Bureau.

## Sur Mac

Une version pour macOS est incluse : voir **LISEZ-MOI-MAC.md** (lanceurs `.command`, impression via CUPS, anti-veille).

## Compteur de téléchargements et galerie en ligne

Dans l'administration, onglet **👥 Invités** :

- **📊 Téléchargements** : nombre de personnes venues voir l'album, de personnes ayant téléchargé, de photos téléchargées, de ZIP téléchargés, et les photos les plus téléchargées. Ne compte que les visites qui passent par ce PC (adresse du mode Internet ou Wi-Fi local), pas tes propres aperçus. Les personnes sont comptées sans garder leur adresse (simple empreinte).
- **🌐 Galerie en ligne** : « ✨ Générer la galerie » crée un petit site complet (dossier `data/galerie-en-ligne`) : grille de photos et vidéos, visionneuse, diaporama plein écran, favoris ❤️ (gardés sur le téléphone), filtre par prénom, mode « au hasard », livre d'or des messages et téléchargement des originaux par lots de ZIP. 4 styles : Fête, Dolce Vita, Noël, Sobre.
- **Mise en ligne gratuite** : glisse le dossier sur https://app.netlify.com/drop (ou Cloudflare Pages, « Direct Upload »), puis colle l'adresse obtenue dans le champ prévu : elle devient le QR code de la page « QR à imprimer ». Toute personne qui a l'adresse peut voir les photos : envoie-la en message privé.
- Quand tu actives « Album téléchargeable », la galerie est aussi préparée automatiquement, et elle est disponible depuis le PC à l'adresse `/galerie` (avec le compteur de téléchargements) tant que le logiciel tourne.
- Regénère la galerie si tu valides ou retires des photos après coup.

## QR code et accès des invités
- **Page à imprimer** : `http://localhost:3000/qr` (bouton dans l'administration) affiche un grand QR code prêt à imprimer.
- **Code de l'événement** (facultatif) : il est ajouté dans le QR code, les invités n'ont rien à saisir, mais quelqu'un qui n'a que l'adresse du site ne peut pas envoyer de photo.
- **Adresse fixe** (facultatif, mode Internet) : avec un compte Cloudflare gratuit et un nom de domaine, crée un tunnel nommé, puis place son jeton dans `tunnel-token.txt` et son adresse (`https://photos.mondomaine.fr`) dans `tunnel-url.txt`, à côté de `start-internet.bat`. Le QR code ne change alors plus.
- **Limite par personne** : nombre maximum de photos par invité (0 = illimité).

## Pour les invités
- **Galerie et réactions** : les invités voient les photos du mur et envoient des réactions (❤️ 😂 😮 👏 🔥) qui s'affichent en flottant sur le mur.
- **Messages** : les invités écrivent un petit mot qui s'affiche en bulle sur le mur (avec modération si elle est activée).
- **Album après la fête** : active « Album téléchargeable » : une page `/album` permet de télécharger chaque photo ou tout en ZIP. Mets son QR code sur le mur ou envoie le lien.

## Ambiance
- **Musique de fond** : ajoute des morceaux (MP3, OGG, WAV, M4A) dans l'administration. Le navigateur du mur demande parfois un clic avant de lancer le son : un double-clic pour le plein écran suffit. La musique baisse pendant les vidéos avec son.
- **Changement de thème automatique** : choisis les thèmes et la durée (de 1 à 60 minutes).
- Les photos sont maintenant envoyées avec une **miniature** : le mur et l'administration restent fluides avec beaucoup de photos.

## Vidéos : couper et changer de caméra (téléphone)
- **Choisir l'extrait** : une fois la vidéo choisie, deux curseurs « Début » et « Fin » permettent de ne garder que le passage voulu (10 secondes maximum, même si la vidéo d'origine est plus longue). La découpe se fait au moment de l'envoi et dure autant que l'extrait. Sur certains iPhone, le navigateur ne sait pas découper : il faut alors raccourcir la vidéo dans la galerie.
- **Caméra avant ou arrière** : « Filmer une vidéo » ouvre la caméra arrière, « 🤳 Filmer avec la caméra avant » le selfie. Avec « Filmer ici » (mode Internet), un bouton 🔄 bascule d'une caméra à l'autre.
- **Arrêter avant 10 s** : pendant un enregistrement « Filmer ici », le bouton devient « ■ Arrêter l'enregistrement ».

## Impression des souvenirs (imprimante photo, ex. DNP DS620, papier 10×15)
1. Installe l'imprimante sous Windows avec son pilote, comme d'habitude, et vérifie qu'elle imprime une page de test.
2. Dans l'administration, section **🖨️ Impression des souvenirs** : clique sur **🔍 Détecter**, choisis ton imprimante et le format du papier 10×15 (souvent « 4x6 » ou « 6x4 »), puis **Enregistre**.
3. Fais une **impression de test** : elle imprime la dernière photo validée. Si les marges ou le sens ne te plaisent pas, essaie un autre format de papier dans la liste.
4. Active **Autoriser les invités à imprimer**. Un bouton « 🖨️ Imprimer cette photo » apparaît alors dans la galerie du téléphone (onglet ❤️ Galerie ou 🖨️ Imprimer).
- **Validation** : par défaut, chaque demande attend ton « ✓ Imprimer » dans la liste. Avec « Imprimer sans validation », tout part tout seul.
- **Limite** : nombre de tirages par personne (2 par défaut, 0 = illimité). Une demande échouée n'est pas comptée.
- **Bandeau** : un titre facultatif est imprimé en bas de chaque tirage.
- Les demandes passent une par une. Si l'impression échoue (imprimante éteinte, plus de papier), la demande reste dans la liste avec un bouton « ↻ Réessayer ».
- Seules les photos s'impriment, pas les vidéos.

## Thème Noël et accessoires sur les photos
- **🎄 Noël** : thème à choisir dans l'administration (guirlandes lumineuses clignotantes, neige qui tombe, cadeaux, sapins, petits ornements sur chaque photo). Chaque photo n'y apparaît qu'une fois.
- **Guirlande** : le réglage « 🎄 Guirlande du thème Noël » (administration) choisit le clignotement : *variée* (change toute seule toutes les 9 secondes entre chenillard, scintillement et respiration douce), *scintillement* (chaque ampoule vacille à son rythme), *chenillard* (les couleurs s'allument à tour de rôle), *respiration douce* ou *fixe*.
- **🎄 Noël, décor enrichi** : le Père Noël et son traîneau (avec deux rennes) traversent le ciel de temps en temps, des boules de Noël se balancent en haut, des étoiles scintillent et la neige tombe en 3 sortes de flocons. En bas : sapin, bonhomme de neige, Père Noël, Mère Noël, renne, cadeaux, bonbon et cloche. Les petits ornements collés sur les photos incluent aussi le Père Noël et la Mère Noël.
- **Emojis par catégories** : dans la section « Animation d'arrivée », les emojis des effets et les autocollants se choisissent parmi 12 onglets (Fête, Anniversaire, Noël, Dolce Vita avec le scooter 🛵, Nature, Visages, Amour, Animaux, Gourmand, Musique et sport, Été et voyage, Rigolo). Les chapeaux ont 6 onglets (Chapeaux, Noël, Fête, Dolce Vita, Rigolo, Animaux). Sur le téléphone, l'éditeur d'accessoires a 10 catégories. Le lien « 🎄 Tout mettre aux couleurs de Noël » remplit les trois listes d'un coup (pense à enregistrer).
- **🖼️ Cadres fournis (un par thème)** : dans « Cadres photo », le bouton « 📦 Installer les cadres des thèmes » ajoute 13 cadres prêts à l'emploi (Noël, Dolce Vita, Dolce Vita Riviera, Classique doré, Polaroïds, Mosaïque, Fête, Rebond, Pluie de photos, Pellicule, Voyage spatial, BD pop-art, Pot-pourri), au format 10×15 pour l'impression. Ils ne sont jamais ajoutés en double. Chaque cadre peut avoir des **zones de texte** (titre, prénom, date, légende) : l'invité les remplit sur son téléphone (le prénom et la date du jour sont préremplis), ou tu fixes le texte toi-même en décochant « L'invité peut modifier ce texte ». Dans « ✏️ Modifier », l'onglet « Zones de texte » permet d'en ajouter, de choisir la police et la couleur, sur les cadres fournis comme sur les tiens. Les images sont régénérables avec `tools/make-frames.js`.
- **Administration en onglets** : 📸 Photos (validation, messages), 🎨 Mur (apparence, QR code, musique, changement de thème automatique), 🎬 Animations, 👥 Invités (envoi des photos, galerie, messages, album), 🖨️ Impression, 🖼️ Cadres et ⚙️ Système (PIN, sauvegarde, remise à zéro). Le bouton « 💾 Enregistrer les réglages » reste affiché en bas de tous les onglets de réglages. Le dernier onglet ouvert est retenu, et le nombre de photos à valider s'affiche sur l'onglet Photos.
- **🖨️ Compteur de tirages sur le téléphone** : quand l'impression est activée, l'invité voit en haut de sa page « Il te reste 2 tirages sur 2 » (avec des pastilles ●○), mis à jour après chaque demande.
- **⚡ Fluidité du mur** : dans les réglages, « Fluidité du mur » (Maximale, Normale, Économe) ajuste le nombre de flocons, d'étoiles et d'emojis qui tombent et coupe les effets coûteux (ombres, boules, traîneau) en mode Économe. Le mur se recharge tout seul quand tu changes ce réglage. Pour voir les images par seconde, appuie sur **D** sur le mur (ou ouvre `/wall?fps=1`). Si ça saccade quand même : dans Chrome ou Edge, vérifie que « Utiliser l'accélération matérielle » est activée (Paramètres > Système) et branche le PC sur secteur en mode performances.
- **♻️ Remise à zéro** : en bas des réglages, tu choisis ce qu'il faut effacer (titre et sous-titre, photos et vidéos, messages des invités) puis tu confirmes. Le dossier de sauvegarde n'est jamais touché, et la numérotation des photos continue (la première photo suivante ne reprend pas le numéro 1, pour ne pas écraser la sauvegarde).
- **QR code du mur** : dans l'administration, tu règles sa taille (50 à 250 %) et tu peux masquer le lien écrit sous le QR code.
- **🛵 Dolce Vita Riviera** : thème inspiré d'une affiche personnalisée. Dans l'administration, section des thèmes, « Fond du thème Riviera » > « Choisir une image… » permet d'envoyer ton image (JPEG, PNG ou WebP, ratio idéal 2,5:1). Le titre et le sous-titre du mur s'écrivent par-dessus (le titre au centre, le sous-titre sur le ruban jaune du bas) : prévois donc une image dont le centre est dégagé. Trois photos y sont pendues, chacune une seule fois. Sans image, un décor par défaut (ciel, carreaux, ruban) s'affiche. L'image est gardée dans `data/bg`, jamais publiée sur GitHub.
- **✨ Accessoires** : sur le téléphone, une fois les photos choisies, un bouton « ✨ Décorer » apparaît sur chaque vignette. L'invité ajoute des accessoires (chapeaux, lunettes, nez et moustaches, fête, Noël, cœurs, rigolo), les **déplace avec le doigt**, les **agrandit et les fait pivoter à deux doigts** (ou avec les boutons ➖ ➕ ↺ ↻ ↔ 🗑), puis valide. Les accessoires sont incrustés dans la photo envoyée. Un interrupteur « ✨ Accessoires sur les photos » dans l'administration permet de les couper.

## Quand une photo est validée

Elle s'affiche en grand avec des confettis et le prénom de l'invité, puis rejoint le thème en cours.

## Où sont les photos ?

Dans `data/photos/`. Les réglages et la liste des photos sont dans `data/state.json`. Pour repartir de zéro, supprimer le dossier `data`.

## Raccourcis sur le mur

| Touche | Action |
|---|---|
| Double-clic / `F` | Plein écran |
| Espace / → | Photo suivante |
