# Maisons Nîmes

Application web partagée (Mathieu, Julia et invités) pour suivre les annonces de maisons autour de Nîmes : carte, classement selon nos critères, liste filtrable, fiches avec analyse du secteur et des trajets, notes, favoris, visites, export PDF.

Fonctionne dans tout navigateur récent (PC, Mac, iPhone, Android). Sur téléphone : « Ajouter à l'écran d'accueil ».

## Ce que contient ce dépôt (public)
Uniquement le code et la base d'adresses publique (BAN). Aucune donnée privée : annonces, notes, cartographie sécuritaire, avis de Jo et points de la Boussole sont dans la base Firebase, protégée par le code familial.

## Mise en place (une seule fois)
1. GitHub Pages : Settings → Pages → « Deploy from a branch », branche `main`, dossier `/ (root)`.
2. Ouvrir l'app → « Préparer le code familial » → choisir un code → « Générer les règles » → copier.
3. Console Firebase, projet `veille-maison` → Realtime Database → Règles → tout remplacer par le texte copié → Publier.
4. Revenir à l'app, saisir le code, charger le fichier `maisons-nimes-installation.json` (fourni à part, jamais dans ce dépôt).
5. Donner l'adresse et le code à Julia.

## Fonctions
- **Carte**, **Classement**, **Annonces** (filtres, barre « Réinitialiser les filtres », retour à la position dans la liste), **Secteurs** (quartiers de Nîmes et communes : carte et fiches sécurité, trajets, annonces), **Visites** (carnets de visites avec ordre, heures, adresses et PDF partageable), **Synthèse**, **Ajouter**.
- **Mises à jour des annonces** : Réglages → « Mise à jour des annonces » → fichier fourni par Claude. Ne modifie que le statut des annonces (retirées des sites), les prix et les agences ; favoris, notes, visites, carnets et ajouts restent intacts.
