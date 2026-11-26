/* Nuvem do dono: login, a barraca, os números (com o mesmo formato que o app já usava) e os pedidos. */
(function(){
const C=window.BARRACA_CONFIG||{};
const configurado=!!(C.supabaseUrl&&C.supabaseKey&&!/COLE_AQUI/.test(C.supabaseUrl+C.supabaseKey));
const sb=configurado?supabase.createClient(C.supabaseUrl,C.supabaseKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce'}}):null;
const N={sb,configurado,user:null,loja:null,lojas:[]};
const erroDe=e=>{const m=(e&&e.message)||String(e||'');return m};

N.sessao=async()=>{if(!sb)return null;const {data}=await sb.auth.getSession();N.user=data.session?data.session.user:null;return N.user};
N.entrarGoogle=()=>sb.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+'/'}});
N.entrarEmail=async email=>{const {error}=await sb.auth.signInWithOtp({email,options:{emailRedirectTo:location.origin+'/'}});if(error)throw error};
N.sair=async()=>{try{await sb.auth.signOut()}catch(e){}location.reload()};
N.minhasLojas=async()=>{const {data,error}=await sb.rpc('barraca_minhas_lojas');if(error)throw error;N.lojas=data||[];return N.lojas};
N.criarLoja=async nome=>{const {data,error}=await sb.rpc('barraca_criar_loja',{p_nome:nome});if(error)throw error;N.lojas.push(data);return data};
N.usarLoja=l=>{N.loja=l;try{localStorage.setItem('barraca-loja',l.id)}catch(e){}N.db=fazerDB(l.id)};
N.lojaSalva=()=>{try{return localStorage.getItem('barraca-loja')}catch(e){return null}};
N.linkCliente=()=>N.loja?location.origin+'/pedir/'+N.loja.slug:'';

/* Muda dados públicos da barraca (nome, Pix, cardápio, aberta). */
N.salvarLoja=async patch=>{const {data,error}=await sb.from('barraca_lojas').update(patch).eq('id',N.loja.id).select().single();if(error)throw error;for(const k in patch)N.loja[k]=data[k];return data};

/* Quem pode mexer */
N.membros=async()=>{const {data,error}=await sb.from('barraca_membros').select('email,criado_em').eq('loja_id',N.loja.id).order('criado_em');if(error)throw error;return data};
N.addMembro=async email=>{const {error}=await sb.from('barraca_membros').insert({loja_id:N.loja.id,email:email.trim().toLowerCase()});if(error&&error.code!=='23505')throw error};
N.tirarMembro=async email=>{const {error}=await sb.from('barraca_membros').delete().eq('loja_id',N.loja.id).eq('email',email);if(error)throw error};

/* Foto do cardápio: diminui no celular antes de mandar. */
N.enviarFoto=async(prodId,file)=>{
 const img=await new Promise((ok,no)=>{const u=URL.createObjectURL(file),i=new Image();i.onload=()=>{URL.revokeObjectURL(u);ok(i)};i.onerror=no;i.src=u});
 const M=900,r=Math.min(1,M/Math.max(img.width,img.height)),w=Math.round(img.width*r),h=Math.round(img.height*r);
 const cv=document.createElement('canvas');cv.width=w;cv.height=h;cv.getContext('2d').drawImage(img,0,0,w,h);
 const blob=await new Promise(ok=>cv.toBlob(ok,'image/jpeg',.82));
 const path=N.loja.id+'/'+prodId.replace(/[^a-z0-9]/gi,'')+'-'+Date.now()+'.jpg';
 const {error}=await sb.storage.from('barraca-fotos').upload(path,blob,{contentType:'image/jpeg',upsert:false,cacheControl:'31536000'});
 if(error)throw error;
 return sb.storage.from('barraca-fotos').getPublicUrl(path).data.publicUrl};
N.apagarFoto=async url=>{const k='/barraca-fotos/';const i=(url||'').indexOf(k);if(i<0)return;try{await sb.storage.from('barraca-fotos').remove([decodeURIComponent(url.slice(i+k.length))])}catch(e){}};

/* Pedidos */
N.pedidos=async()=>{const ontem=new Date(Date.now()-36*3600e3).toISOString();
 const {data,error}=await sb.from('barraca_pedidos').select('*').eq('loja_id',N.loja.id).or(`criado_em.gte.${ontem},status.in.(novo,pago,pronto)`).order('criado_em',{ascending:false}).limit(150);
 if(error)throw error;return data};
/* Muda um pedido. Com "so" só muda se o pedido ainda estiver daquele jeito (evita lançar duas vezes no caixa). */
N.mudarPedido=async(id,patch,so)=>{let q=sb.from('barraca_pedidos').update({...patch,atualizado_em:new Date().toISOString()}).eq('id',id);
 if(so)for(const k in so)q=q.eq(k,so[k]);const {data,error}=await q.select();if(error)throw error;return data&&data[0]||null};
N.ouvirPedidos=(cb,status)=>sb.channel('pedidos-'+N.loja.id).on('postgres_changes',{event:'*',schema:'public',table:'barraca_pedidos',filter:'loja_id=eq.'+N.loja.id},p=>cb(p.eventType,p.new,p.old)).subscribe(s=>status&&status(s));

/* Banco dos números, com o mesmo jeito de usar do app antigo:
   db.doc('barraca/config').set({...}) / .onSnapshot(fn)  e  db.collection('caixa').onSnapshot(fn) */
function fazerDB(lojaId){
 const docs=new Map(),docSubs=[],colSubs=[];let carregou=false,carregando=null;
 const snap=v=>({exists:v!=null,data:()=>v,metadata:{fromCache:false}});
 const igual=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 function chega(chave,valor,inicial){
  if(!inicial&&igual(docs.get(chave),valor))return;
  docs.set(chave,valor);
  docSubs.forEach(s=>{if(s.path===chave)s.cb(snap(valor))});
  const col=chave.split('/')[0],id=chave.slice(col.length+1);
  colSubs.forEach(s=>{if(s.col===col)s.cb({metadata:{fromCache:false},docChanges:()=>[{type:'modified',doc:{id,data:()=>valor}}]})});
 }
 async function atualizar(){
  if(carregando)return carregando;
  carregando=(async()=>{
   const {data,error}=await sb.from('barraca_dados').select('chave,valor').eq('loja_id',lojaId);
   if(error)throw error;
   const primeira=!carregou;carregou=true;
   if(primeira){
    data.forEach(r=>docs.set(r.chave,r.valor));
    docSubs.forEach(s=>s.cb(snap(docs.get(s.path))));
    colSubs.forEach(emiteCol);
   }else data.forEach(r=>chega(r.chave,r.valor));
  })().catch(e=>{docSubs.concat(colSubs).forEach(s=>s.err&&s.err({code:'unavailable',message:erroDe(e)}));throw e}).finally(()=>{carregando=null});
  return carregando;
 }
 function emiteCol(s){const ch=[];docs.forEach((v,k)=>{if(k.startsWith(s.col+'/'))ch.push({type:'added',doc:{id:k.slice(s.col.length+1),data:()=>v}})});
  s.cb({metadata:{fromCache:false},docChanges:()=>ch})}
 let tAt=null;const depois=()=>{clearTimeout(tAt);tAt=setTimeout(()=>atualizar().catch(()=>{}),300)};
 sb.channel('dados-'+lojaId).on('postgres_changes',{event:'*',schema:'public',table:'barraca_dados',filter:'loja_id=eq.'+lojaId},p=>{if(p.new&&p.new.chave)chega(p.new.chave,p.new.valor)})
  .subscribe(s=>{if(s==='SUBSCRIBED'&&carregou)depois()});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&carregou)depois()});
 addEventListener('online',()=>{if(carregou)depois()});
 setTimeout(()=>atualizar().catch(()=>{}),0);
 return {
  doc:path=>({
   async set(v){const {error}=await sb.from('barraca_dados').upsert({loja_id:lojaId,chave:path,valor:v,atualizado_em:new Date().toISOString()});
    if(error){const e=new Error(error.message);e.code=error.code==='42501'?'invalid_argument':'unavailable';throw e}
    docs.set(path,v)},
   onSnapshot(cb,err){const s={path,cb,err};docSubs.push(s);if(carregou)setTimeout(()=>cb(snap(docs.get(path))),0)}
  }),
  collection:col=>({onSnapshot(cb,err){const s={col,cb,err};colSubs.push(s);if(carregou)setTimeout(()=>emiteCol(s),0)}}),
  atualizar
 };
}
window.NUVEM=N;
})();
