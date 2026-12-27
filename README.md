# Solgys Apps — site public

Site GitHub Pages de Solgys Apps : la page d’accueil et les pages publiques de **Jauge**, l’application iPhone de comparaison des prix des carburants, et les pages publiques de **Roule-Boule**, le jeu iPhone.

## Page d’accueil

`index.html` présente Jauge : l’accroche, le badge officiel de l’App Store (`assets/app-store-badge-fr.svg`, le même fichier que dans l’application), les atouts avec les visuels de l’App Store, les fonctions gratuites et Jauge ONE. Ses textes reprennent la description de l’App Store : à relire à chaque nouvelle version (prix, fonctions gratuites ou payantes).

## Pages de Jauge

- Assistance : <https://solgys-apps.github.io/lajauge/support/>
- Politique de confidentialité : <https://solgys-apps.github.io/lajauge/privacy/>
- E-mail : `solgys.apps@gmail.com`, avec un objet préfixé « Jauge ».
- Dans le record CloudKit `CommunityPolicy` nommé `community-policy-v1`, renseigner l’URL de la page d’assistance dans `supportURL`.

La page d’assistance ouvre la messagerie de l’utilisateur ; aucun message n’est envoyé automatiquement. Les demandes de confidentialité sont adressées au même support. Le symbole publié provient directement de la ressource `BrandSymbol` officielle de l’application iOS.

`privacy.html`, à la racine, renvoie vers la politique de confidentialité de Jauge pour les anciens liens.

`app-ads.txt` est à la racine : Google le lit à la racine du site indiqué sur la fiche App Store.

## Pages de Roule-Boule

- Assistance : <https://solgys-apps.github.io/roule-boule/support/>
- Politique de confidentialité : <https://solgys-apps.github.io/roule-boule/privacy/> (c’est l’adresse donnée à Apple sur la fiche App Store et à Google dans AdMob, pour le message de consentement européen).
- E-mail : `solgys.apps@gmail.com`, avec un objet préfixé « Roule-Boule ».
- `roule-boule/index.html` renvoie vers l’assistance.

Chaque page contient le français et l’anglais ; elle montre la langue du navigateur (français, sinon anglais), et un bouton change de langue (`#fr` ou `#en` à la fin de l’adresse force la langue). Le style est celui du jeu : `assets/roule-boule-pages.css`, police Fredoka (`assets/fonts/fredoka-latin-*.woff2`, licence dans `assets/fonts/LICENSE-Fredoka.txt`), icône `assets/icons/roule-boule-*.png`, image de partage `assets/og/roule-boule.png`. Le texte de la confidentialité dit la même chose que la page du jeu (Réglages, « Confidentialité ») et que le dossier App Store du dépôt du jeu : changer les trois ensemble. Ces pages ne portent pas la bannière Apple de Jauge.

## Pages « Prix des carburants »

- France : <https://solgys-apps.github.io/lajauge/prix-carburant/>
- Une page par département (96) et une page par ville qui compte au moins 3 stations avec un prix valable.

Ces pages servent à être trouvées dans Google par ceux qui cherchent le prix des carburants dans leur ville. Elles donnent les prix officiels et proposent d’installer Jauge.

Les prix viennent du fichier public « Prix des carburants en France » (data.economie.gouv.fr, Licence Ouverte 2.0). Règles, les mêmes partout : un prix de plus de 30 jours n’est pas montré, ni un carburant déclaré en rupture, ni un prix impossible (moins de 0,40 € ou plus de 3,50 € le litre). Le fichier ne donne pas l’enseigne des stations : elle vient de l’application (voir « Enseignes » ci-dessous).

Les pages sont écrites par un outil, jamais à la main :

```
curl --compressed -o /tmp/stations.json "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/exports/json"
node _tools/prix-carburant/build.js --stations /tmp/stations.json
node _checks/prix-carburant.mjs
```

- `_tools/prix-carburant/build.js` écrit toutes les pages et `sitemap.xml`. Une page qui n’a plus lieu d’être est écartée dans `_tools/prix-carburant/ecartes/`, jamais effacée.
- `_tools/prix-carburant/communes.json` : noms officiels des communes et des départements (paquet `@etalab/decoupage-administratif` 6.1.0, Licence Ouverte 2.0).
- `assets/prix-carburant.js` : le même code écrit les pages et, à chaque visite, relit les prix dans le fichier de l’État depuis le navigateur du visiteur (pages des villes et des départements). Si le site de l’État ne répond pas, la page garde ses prix datés. La page France garde les moyennes du jour où l’outil a tourné : relancer l’outil de temps en temps.
- `assets/prix-carburant.css` : le style de ces pages, en plus de `assets/jauge-pages.css`.
- Enseignes : `_tools/prix-carburant/enseignes.json` (station → enseigne) et les logos de `assets/enseignes/` sont repris de l’application par `python3 _tools/prix-carburant/enseignes.py chemin/vers/LaJauge-iOS`, avec les mêmes règles qu’elle. La liste vient d’OpenStreetMap (ODbL) : la mention « © les contributeurs d’OpenStreetMap » est écrite en bas des pages. Une station que l’application ne reconnaît pas garde son adresse seule, avec une pompe grise. Les logos servent seulement à reconnaître les stations ; l’ancien logo de Jauge n’y figure jamais. À relancer quand l’application met sa liste à jour, puis relancer `build.js`.
- `_checks/prix-carburant.mjs` contrôle les règles de prix, les enseignes et leurs logos, les liens, la bannière Apple, `sitemap.xml` et `robots.txt`.

## Référencement

- `sitemap.xml` (écrit par l’outil) et `robots.txt` sont à la racine. Le plan du site est à déclarer une fois dans Google Search Console. La balise `google-site-verification` de l’accueil prouve à Google que le site est le nôtre : ne pas la retirer.
- Chaque page publique de Jauge porte la balise `apple-itunes-app` : sur iPhone, Safari affiche en haut la bannière « Jauge – Ouvrir / Obtenir ». La page des statistiques ne la porte pas et n’est pas dans le plan du site. Les pages de Roule-Boule ne la portent pas non plus.

## Publication

Le dépôt est publié sous le nom `solgys-apps.github.io` dans l’organisation GitHub `Solgys-apps`, avec GitHub Pages configuré sur la branche `main` et le dossier racine.

Les adresses se terminent par un slash (`/lajauge/privacy/`) : c’est normal, et aucune extension `.html` n’est nécessaire. Les liens internes utilisent cette variante.
