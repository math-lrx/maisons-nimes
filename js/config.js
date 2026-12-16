/* Configuration publique (la clé Firebase d'une app web n'est pas secrète : l'accès est protégé par les règles de la base). */
window.MN_CONFIG = {
  firebase: {
    apiKey: "AIzaSyAgbtsYdvoXBYa5s1OR4b2SA7X6RlporWo",
    authDomain: "veille-maison.firebaseapp.com",
    databaseURL: "https://veille-maison-default-rtdb.europe-west1.firebasedatabase.app",
    projectId: "veille-maison",
    storageBucket: "veille-maison.firebasestorage.app",
    messagingSenderId: "470695735653",
    appId: "1:470695735653:web:fdeec57f686fbc0583b18c"
  },
  racine: "maisons",          // branche de la base, séparée de l'ancienne veille
  sel: "maisons-nimes|"       // préfixe du code familial avant hachage
};
