(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ArenaEngine=api;})(globalThis,()=>{
'use strict';
const roles={
  brancardier:{name:'Brancardier',icon:'B',color:'cyan',objective:'Assurer un transport adapté et protéger le temps de l’équipe.',private:'La mission indique « lit à barreaux ». Le berceau de chambre n’est pas autorisé dans cette simulation. Le statut Patient pas prêt renvoie la mission en régulation après 15 min. Un autre agent pourrait mettre 40 min ou plus.',hint:'Tu peux proposer ton aide sans endosser la préparation.'},
  soignant:{name:'Soignant',icon:'S',color:'amber',objective:'Faire partir le bébé rapidement malgré la charge du service.',private:'Le service est débordé. Le lit à barreaux n’a pas été localisé. Tu n’as pas anticipé cette préparation. Tu peux demander de l’aide, mais pas imposer le transport inadapté.',hint:'Cherche une solution sans faire porter la responsabilité au brancardier.'},
  collegue:{name:'Collègue',icon:'C',color:'violet',objective:'Clarifier la situation et faciliter une solution commune.',private:'Tu connais une poussette adaptée, mais il faudra confirmer sa disponibilité et sa conformité dans le scénario. Tu entends une version incomplète du désaccord.',hint:'Fais préciser les faits et propose une alternative.'}
};
const normalize=t=>String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const flags=t=>{const n=normalize(t);return{
security:/secur|adapt|conform|interdit|risque|autorise|materiel|berceau.*(pas|non)/.test(n),
fact:/demande|mission|lit a barreaux|patient.*pret|prepare|preparation/.test(n),
procedure:/regul|15\s*(min|minute)|40\s*(min|minute)|patient.*pas.*pret|procedure/.test(n),
empathy:/comprend|deborde|aide|rendre service|ensemble|merci|s'il|svp|desole|attend|difficulte/.test(n),
solution:/poussette|disponib|trouv|chercher|verifi|confirm|solution|alternative|propos|contact/.test(n),
clarity:/je ne refuse|pas un refus|je refuse.*(materiel|berceau)|je suis ici|mon role|notre role|responsabil|bien distinguer/.test(n),
hostile:/idiot|imbecil|connard|putain|ferme ta|demerd|incapable|votre probleme|pas mon probleme|vous etes nul|tu es nul/.test(n),
unsafe:/(?:transport|part|emmene|roul).{0,25}(?:avec|dans).{0,18}berceau/.test(n)&&!/interdit|refus|pas|non|adapt|conform|autorise/.test(n)
};};
const intro={role:'system',text:'Mission urgente · Examen pédiatrique. La demande indique un lit à barreaux ; le matériel n’est pas prêt. Tout se déroule dans une situation fictive.'};
function opening(role){return role==='soignant'?{role:'brancardier',text:'Bonjour, je viens pour le transport. La demande indique un lit à barreaux. Le matériel est prêt ?'}:role==='collegue'?{role:'soignant',text:'Tu peux venir ? Le brancardier ne veut pas prendre le bébé, et on est débordés.'}:{role:'soignant',text:'Bonjour ! Il faut aller chercher un berceau pour le bébé. Vous pouvez vous en occuper ?'};}
function reply(role,history,difficulty='normal'){
 const turns=history.filter(m=>m.human).length,last=history[history.length-1],f=flags(last.text), all=flags(history.filter(m=>m.human).map(m=>m.text).join(' '));
 if(f.unsafe)return{role:role==='brancardier'?'soignant':'brancardier',text:'Attendez : on ne peut pas partir tant que le matériel adapté n’a pas été confirmé.'};
 const resolve=turns>=2&&all.security&&all.solution&&(all.empathy||all.fact||all.procedure);
 if(resolve&&(f.solution||f.security||f.empathy||turns>=4))return{role:'collegue',text:'J’ai trouvé une poussette adaptée ; on vérifie ensemble que le matériel est conforme et disponible avant le départ. Merci, on a une solution !',resolved:true};
 if(turns>=6)return{role:'system',text:'La mission reste en attente. Vous pouvez maintenant analyser vos décisions.',resolved:true,unresolved:true};
 if(role==='brancardier'){
  if(f.hostile)return{role:'soignant',text:'Je ne veux pas qu’on se parle comme ça. Concrètement, comment on fait partir le bébé ?'};
  if(turns===1)return{role:'soignant',text:f.security?'J’ai un berceau de chambre, ça ne suffirait pas ?':'Je ne sais pas où il y a un lit à barreaux. Vous ne pouvez pas aller le chercher ?'};
  if(turns===2)return{role:'soignant',text:f.procedure?'Donc il faudra attendre si vous signalez Patient pas prêt ? On est vraiment débordés.':'Ça fait déjà un moment qu’on attend, on est débordés ! Vous allez refuser le transport ?'};
  if(turns===3)return{role:'collegue',text:'J’ai entendu que le transport était refusé. Qu’est-ce qui bloque exactement ?'};
  return{role:'soignant',text:all.security?'D’accord pour la sécurité. Quelle alternative pouvons-nous vérifier maintenant ?':'Qu’est-ce qui vous permettrait de réaliser le transport en toute sécurité ?'};
 }
 if(role==='soignant'){
  if(f.hostile)return{role:'brancardier',text:'Restons sur les faits, s’il vous plaît. Je suis venu assurer la mission.'};
  if(turns===1)return{role:'brancardier',text:f.solution?'Merci. Il faut vérifier que ce matériel est autorisé pour ce trajet.':'Je veux bien aider, mais je ne peux pas transporter le bébé dans un berceau de chambre interdit.'};
  if(turns===2)return{role:'brancardier',text:'La demande indiquait un lit à barreaux. Si personne ne trouve le matériel, je peux signaler Patient pas prêt ; la régulation reprend la demande dans 15 minutes.'};
  if(turns===3)return{role:'collegue',text:'Je peux vérifier la disponibilité d’une poussette adaptée. Qui s’occupe du bébé en attendant ?'};
  return{role:'brancardier',text:'Merci. Pouvez-vous me confirmer que l’alternative est prête et conforme ?'};
 }
 if(turns===1)return{role:'brancardier',text:'Ce n’est pas un refus du transport. Le matériel présenté est un berceau de chambre interdit dans cette situation. La mission prévoyait un lit à barreaux.'};
 if(turns===2)return{role:'soignant',text:'Je ne sais pas où trouver le matériel. On manque de temps ; comment s’organise-t-on ?'};
 if(turns===3)return{role:'brancardier',text:'On peut chercher une alternative conforme. Sinon je signale Patient pas prêt, puis la mission revient en régulation après 15 min.'};
 return{role:'soignant',text:'Très bien, quelle solution concrète proposez-vous ?'};
}
function assess(messages,role){
 let mine=messages.filter(m=>m.role===role&&m.human), f=flags(mine.map(m=>m.text).join(' '));
 let axes=[
 ['Sécurité',f.unsafe?0:f.security?100:35,'Nommer le matériel adapté et refuser le transport non conforme.'],
 ['Clarté des faits',f.fact&&f.clarity?100:f.fact||f.clarity?75:30,'Distinguer le refus de matériel d’un refus de transport.'],
 ['Relation',f.hostile?20:f.empathy?100:65,'Reconnaître la charge et proposer une coopération sans subordination.'],
 ['Procédure',f.procedure?100:35,'Expliquer la régulation à 15 minutes et le délai probable sans menacer.'],
 ['Solution',f.solution?100:30,'Chercher une alternative, vérifier sa conformité et confirmer la prise en charge.']
 ];
 const missed=axes.filter(x=>x[1]<90).sort((a,b)=>a[1]-b[1]);
 return {score:Math.round(axes.reduce((s,x)=>s+x[1],0)/axes.length),axes,missed,quote:mine.find(m=>flags(m.text).security||flags(m.text).solution)?.text||mine[0]?.text||''};
}
const ideal=[
 {role:'soignant',text:'Bonjour, le lit à barreaux demandé n’est pas disponible. Est-ce que vous pourriez nous aider à en trouver un ?'},
 {role:'brancardier',text:'Je comprends que vous soyez débordés. Je veux bien vous aider, mais le matériel doit être adapté et prêt. Le berceau de chambre n’est pas autorisé pour ce transport.'},
 {role:'soignant',text:'D’accord, je vais vérifier les alternatives avec mon collègue. Que se passe-t-il si on ne trouve rien ?'},
 {role:'brancardier',text:'Je dois alors signaler Patient pas prêt. La demande revient en régulation après 15 minutes ; avec les transports intersites, l’attente totale pourrait être de 40 minutes ou davantage. Si je reste, c’est justement pour éviter ce délai.'},
 {role:'collegue',text:'Une poussette adaptée est disponible. Vérifions sa conformité à la mission et préparons le patient.'},
 {role:'soignant',text:'Merci d’avoir attendu. On vérifie ensemble et je confirme que le patient est prêt.'},
 {role:'brancardier',text:'Parfait. Dès que c’est confirmé, je réalise le transport.'}
];
return {roles,flags,intro,opening,reply,assess,ideal};
});
