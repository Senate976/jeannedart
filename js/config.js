/* Adresse publique du site (pour le lien d'invitation) et serveur de mise en relation.
   peer vide = service public gratuit de PeerJS. Exemple privé : {host:'mon-serveur.fr',port:443,secure:true,path:'/'} */
export const SITE='https://senate976.github.io/jeannedart/';
export const PEER={};
/* Base des amis et des tournois (Supabase) : remplie par « node server/club.mjs adresse clé ». Vide = menus masqués. */
export const CLUB={url:'',key:''};
/* Modes activables : false = le mode disparaît de l'appli (menus, liens, notifications).
   Sert à fabriquer une version gratuite et une version payante avec le même code. */
export const MODES={train:true,cups:true};
