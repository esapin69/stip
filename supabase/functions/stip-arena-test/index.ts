// Isolated beta: no existing STIP tables are changed. Only this room table is used.
const URL=Deno.env.get('SUPABASE_URL')!;
const SERVICE=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON=Deno.env.get('SUPABASE_ANON_KEY')!;
const PREVIEW_HASH=Deno.env.get('ARENA_PREVIEW_HASH')||'';
const roles=['brancardier','soignant','collegue'];
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,x-stip-session,x-arena-access,apikey,authorization,cache-control,pragma','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store','Content-Type':'application/json'};
const J=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:cors});
const sha=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))).map(b=>b.toString(16).padStart(2,'0')).join('');
const random=()=>crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
const validRole=(v:unknown)=>typeof v==='string'&&roles.includes(v);
const validID=(v:unknown)=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const validToken=(v:unknown)=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const err=(msg:string,status=400)=>Object.assign(new Error(msg),{status});
async function rest(path:string,method='GET',body?:unknown,prefer='return=representation'){
 const r=await fetch(URL+'/rest/v1/stip_arena_rooms'+path,{method,headers:{apikey:SERVICE,authorization:'Bearer '+SERVICE,'content-type':'application/json',prefer},body:body===undefined?undefined:JSON.stringify(body)});
 if(!r.ok)throw err('Service temporairement indisponible.',503);
 return r.status===204?[]:await r.json();
}
async function authorized(req:Request){
 const preview=req.headers.get('x-arena-access')||'';
 if(preview.length===48&&Date.now()<Date.parse('2026-12-20T00:00:00Z')&&await sha(preview)===PREVIEW_HASH)return true;
 const session=req.headers.get('x-stip-session')||'';if(session.length<32||session.length>180)return false;
 const r=await fetch(URL+'/functions/v1/stip-access',{method:'POST',headers:{'content-type':'application/json',apikey:ANON,authorization:'Bearer '+ANON,'x-stip-session':session},body:JSON.stringify({action:'me'})});
 if(!r.ok)return false;const j=await r.json();return Boolean(j.permissions?.planning_team||j.permissions?.activity||j.permissions?.assistant_enabled);
}
const pub=(row:any)=>{const s=row.state;return {id:row.id,rev:row.rev,status:s.status,hostRole:s.hostRole,turn:s.turn,players:Object.fromEntries(Object.keys(s.players).map(k=>[k,true])),messages:s.messages,invite:s.invite}};
const intro={role:'system',text:'Mission urgente · examen pédiatrique. Le lit à barreaux demandé n’est pas prêt. Le service est sous pression. Chaque joueur dispose d’informations propres à son rôle.'};
const advance=(s:any,role:string)=>{const list=roles.filter(k=>s.players[k]);return list[(list.indexOf(role)+1)%list.length]};
async function get(id:string){
 if(!validID(id))throw err('Salon introuvable.',404);
 const rows=await rest('?id=eq.'+id+'&select=id,rev,state,expires_at');const row=rows[0];if(!row||Date.parse(row.expires_at)<Date.now())throw err('Salon introuvable ou expiré.',404);return row;
}
async function write(row:any,state:any){
 const rows=await rest('?id=eq.'+row.id+'&rev=eq.'+row.rev,'PATCH',{state,rev:row.rev+1});
 if(!rows.length)throw err('Le salon vient de changer. Patientez puis réessayez.',409);return rows[0];
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return J({error:'Méthode non autorisée.'},405);
 try{
 const raw=await req.text();if(raw.length>5000)throw err('Requête trop longue.',413);
 const b=JSON.parse(raw);
 if(b.action==='create'){
  if(!await authorized(req))throw err('Accès de test ou session GHE requise.',403);
  if(!validRole(b.role))throw err('Rôle non valide.');
  const now=new Date().toISOString();await rest('?expires_at=lt.'+encodeURIComponent(now),'DELETE',undefined,'return=minimal');
  const active=await rest('?select=id&limit=20');if(active.length>=20)throw err('Nombre maximal de salons atteint. Réessayez plus tard.',429);
  const token=random(),id=crypto.randomUUID(),invite=random(),state={status:'lobby',hostRole:b.role,turn:null,players:{[b.role]:await sha(token)},messages:[],invite};
  const rows=await rest('','POST',{id,rev:0,state,expires_at:new Date(Date.now()+90*60*1000).toISOString()});return J({token,room:pub(rows[0])});
 }
 if(b.action==='join'){
  if(!validRole(b.role)||!validToken(b.invite))throw err('Invitation non valide.',403);
  const row=await get(b.id),s=row.state;
  if(s.invite!==b.invite)throw err('Invitation non valide.',403);
  if(s.status!=='lobby')throw err('La mission a déjà commencé.',409);
  if(s.players[b.role])throw err('Ce rôle est occupé. Choisissez un autre rôle.',409);
  const token=random();s.players[b.role]=await sha(token);return J({token,room:pub(await write(row,s))});
 }
 const row=await get(b.id),s=row.state;
 if(!validToken(b.token))throw err('Accès au salon refusé.',403);
 const hash=await sha(b.token),role=roles.find(k=>s.players[k]===hash);
 if(!role)throw err('Accès au salon refusé.',403);
 if(b.action==='state')return J({room:pub(row)});
 if(b.action==='start'){
  if(role!==s.hostRole||s.status!=='lobby'||Object.keys(s.players).length<2)throw err('Impossible de lancer cette mission.',409);
  s.status='playing';s.turn=s.players.soignant?'soignant':roles.find(k=>s.players[k]);s.messages=[intro];
 }else if(b.action==='send'){
  if(s.status!=='playing'||s.turn!==role)throw err('Ce n’est pas votre tour.',409);
  const t=typeof b.text==='string'?b.text.trim():'';
  if(!t||t.length>600)throw err('Écrivez une réponse de 1 à 600 caractères.');
  s.messages.push({role,text:t,human:true});if(s.messages.filter((m:any)=>m.human).length>=9){s.status='finished';s.turn=null;s.messages.push({role:'system',text:'Fin du temps de dialogue. Débriefing disponible.'})}else{s.turn=advance(s,role);if(s.messages.filter((m:any)=>m.human).length===4&&!s.players.collegue)s.messages.push({role:'collegue',text:'Je peux vérifier si une poussette adaptée est disponible. Pouvez-vous clarifier le blocage ?'})}
 }else if(b.action==='finish'){
  if(s.status!=='playing'||!s.messages.some((m:any)=>m.human))throw err('La mission n’a pas encore commencé.',409);
  s.status='finished';s.turn=null;s.messages.push({role:'system',text:'Fin du jeu de rôle. Retrouvez le dialogue de référence dans le débriefing.'});
 }else throw err('Action inconnue.');
 return J({room:pub(await write(row,s))});
 }catch(e:any){return J({error:e?.status?e.message:'Requête invalide ou service temporairement indisponible.'},e?.status||400)}
});
