/* Textes légaux. ED : à compléter par l'éditeur ; tant qu'un champ est vide, il s'affiche entre crochets. */
export const ED={nom:'',statut:'',adresse:'',siret:'',email:'',directeur:'',hebergeur:'',mediateur:'',prix:'',maj:''};
const L={nom:'nom ou société',statut:'statut juridique',adresse:'adresse',siret:'numéro SIRET',email:'adresse e-mail',directeur:'directeur de la publication',hebergeur:'hébergeur, avec son adresse',mediateur:'médiateur de la consommation, avec son site',prix:'prix TTC et durée',maj:'date'};
const e=k=>ED[k]||`[${L[k]}]`;
export const LEGAL={
cgv:['Conditions générales',()=>[
['1. Objet',`Ces conditions régissent l’usage de l’application et la vente de ses options payantes. Elles lient l’utilisateur à l’éditeur : ${e('nom')}, ${e('statut')}, ${e('adresse')}, SIRET ${e('siret')}. Utiliser l’application vaut acceptation.`],
['2. Service','L’application compte les points de parties de fléchettes, au besoin grâce à la caméra du téléphone, et permet de jouer à distance et d’organiser des tournois privés. La lecture par caméra est une aide : le score validé par les joueurs fait foi.'],
['3. Compte','Le pseudo est unique et ne doit ni tromper sur l’identité, ni porter atteinte à autrui. Le compte est attaché au téléphone. Il peut être supprimé à tout moment dans les réglages.'],
['4. Prix et paiement',`L’offre payante est proposée au prix de ${e('prix')}, affiché avant tout achat. Le paiement passe par la boutique d’applications, selon ses propres conditions.`],
['5. Abonnement','L’abonnement se renouvelle automatiquement, sauf résiliation au moins 24 heures avant l’échéance, depuis la boutique d’applications. La résiliation prend effet à la fin de la période payée.'],
['6. Droit de rétractation','Le consommateur dispose de 14 jours pour se rétracter, sans motif. S’il demande l’accès immédiat au contenu numérique et renonce expressément à ce droit, il ne peut plus l’exercer une fois l’accès fourni. Les remboursements suivent la procédure de la boutique d’applications.'],
['7. Conduite','Pas de contenu illicite, choquant ou portant atteinte à la vie privée, en image, en voix, en photo ou en pseudo. Un compte qui enfreint cette règle peut être suspendu.'],
['8. Disponibilité et responsabilité','L’éditeur s’efforce d’assurer le service, sans garantir une disponibilité permanente. Le jeu à distance dépend de la connexion des joueurs. Les fléchettes sont lancées sous la responsabilité de chacun : installer le téléphone hors de la trajectoire. Rien ici ne limite les garanties légales dues au consommateur.'],
['9. Garantie légale','Le consommateur bénéficie de la garantie légale de conformité des contenus et services numériques (articles L.224-25-12 et suivants du Code de la consommation).'],
['10. Licence du logiciel','Le logiciel est libre, sous licence GNU AGPL-3.0. Ces conditions portent sur le service et ne restreignent pas les droits donnés par cette licence.'],
['11. Litiges',`Droit français. En cas de désaccord, écrire d’abord à ${e('email')}. À défaut de solution, le consommateur peut saisir gratuitement : ${e('mediateur')}.`]]],
priv:['Confidentialité',()=>[
['Responsable',`${e('nom')}, ${e('adresse')}. Contact : ${e('email')}.`],
['Ce qui reste sur le téléphone','Les statistiques, les règles choisies et les images de la caméra servant à compter les points. L’analyse se fait sur l’appareil. Quand une volée peut finir le match, une courte vidéo sans le son est gardée pour revoir la flèche gagnante. Elle s’efface à la partie suivante ou en quittant, et n’est envoyée à personne sauf si tu la partages.'],
['Ce qui est enregistré en ligne','Le pseudo, la photo de profil si tu en choisis une, tes amis, tes invitations, tes tournois et leurs résultats, tes choix de notifications et la date de dernière activité. Base : l’exécution du service demandé.'],
['Pendant un match à distance','L’image, la voix et la photo de chaque volée vont directement d’un joueur à l’autre, chiffrées, sans être enregistrées par nous. Les autres joueurs et le serveur de mise en relation peuvent voir ton adresse IP.'],
['Qui voit quoi','Tes amis et les joueurs de tes tournois voient ton pseudo et ta photo. Rien n’est vendu, il n’y a ni publicité ni traceur.'],
['Durée','Les données en ligne sont gardées tant que le compte existe. « Supprimer mon compte » les efface aussitôt, tournois organisés compris.'],
['Hébergement',`${e('hebergeur')}.`],
['Tes droits',`Accès, rectification, effacement, opposition, limitation, portabilité : écrire à ${e('email')}. Réclamation possible auprès de la CNIL (cnil.fr).`]]],
ment:['Mentions légales',()=>[
['Éditeur',`${e('nom')}, ${e('statut')}, ${e('adresse')}, SIRET ${e('siret')}.`],['Directeur de la publication',e('directeur')],['Contact',e('email')],['Hébergement',e('hebergeur')],
['Propriété','Le nom et le logo appartiennent à l’éditeur. Le code source est publié sous licence GNU AGPL-3.0.']]],
lic:['Licences',()=>[
['Logiciel libre','Licence GNU AGPL-3.0 : tu peux l’utiliser, le modifier et le partager, à condition de fournir son code source avec lui.'],
['Composants','Modèles de cible : dartscribe, geforcefan (AGPL-3.0). ONNX Runtime, Microsoft (MIT). PeerJS (MIT). Icônes Lucide (ISC). Photos d’entraînement : aidartboard-dataset (CC BY 4.0), DARTS de Mattias Huen (MIT), DeepDarts de William McNally et coll. (MIT), jeu dartscribe d’Ercan Akyürek (CC BY-SA 4.0, images recadrées et modifiées).']]]};
export const updated=()=>'Mise à jour : '+e('maj');
