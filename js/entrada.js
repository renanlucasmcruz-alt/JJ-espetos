/* Tela de entrada: login com Google (ou link no e-mail), criar a barraca e abrir o app. */
(async function(){
const N=window.NUVEM,g=document.getElementById('gate'),gb=document.getElementById('gbody');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const GICON='<svg viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
const CACHE='barraca-lojas-cache';
function tela(html){gb.innerHTML=html;g.hidden=false}
function abrir(){g.hidden=true;window.iniciarApp()}
if('serviceWorker' in navigator)addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));

if(!N.configurado){tela(`<h1>JJ Espetos</h1><p class="lead">O app ainda não foi ligado ao banco de dados. Falta colocar o endereço do Supabase em js/config.js.</p><button class="gbtn" id="glocal">Usar só neste celular por enquanto</button>`);
 document.getElementById('glocal').onclick=abrir;return}

const erroUrl=new URLSearchParams(location.hash.slice(1)).get('error_description')||new URLSearchParams(location.search).get('error_description');
let u=null;try{u=await N.sessao()}catch(e){}

function login(msg){
 tela(`<h1>JJ Espetos</h1><p class="lead">Entre pra ver os números da barraca e receber os pedidos.</p>
  <button class="gbtn" id="ggoogle">${GICON}Entrar com o Google</button>
  <div class="gor">ou</div>
  <span class="chip"><input id="gemail" type="email" inputmode="email" autocomplete="email" placeholder="Seu e-mail" aria-label="Seu e-mail"></span>
  <button class="ghost" id="gmail">Receber link de entrada no e-mail</button>
  <p class="gmsg ${msg&&msg.bad?'bad':''}" id="gmsg">${msg?esc(msg.t):''}</p>`);
 document.getElementById('ggoogle').onclick=async()=>{try{const {error}=await N.entrarGoogle();if(error)throw error}catch(e){document.getElementById('gmsg').className='gmsg bad';document.getElementById('gmsg').textContent='Não deu pra abrir o Google. Confira a internet.'}};
 document.getElementById('gmail').onclick=async()=>{const e=document.getElementById('gemail').value.trim(),m=document.getElementById('gmsg');
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)){m.className='gmsg bad';m.textContent='Coloque um e-mail certo.';return}
  m.className='gmsg';m.textContent='Mandando…';
  try{await N.entrarEmail(e);m.textContent='Pronto. Abra o seu e-mail neste celular e toque no link que chegou.'}catch(x){m.className='gmsg bad';m.textContent='Não deu pra mandar agora. Espere um pouco e tente de novo.'}};
}
if(!u){login(erroUrl?{t:'Não deu pra entrar: '+erroUrl,bad:true}:null);
 N.sb.auth.onAuthStateChange((ev,s)=>{if(s&&s.user)location.replace('/')});return}
if(location.hash.includes('access_token')||location.search.includes('code='))history.replaceState(null,'',location.pathname);

let lojas=null;
try{lojas=await N.minhasLojas();try{localStorage.setItem(CACHE,JSON.stringify({email:u.email,lojas}))}catch(e){}}
catch(e){try{const c=JSON.parse(localStorage.getItem(CACHE));if(c&&c.email===u.email)lojas=c.lojas}catch(x){}
 if(!lojas){tela(`<h1>Sem internet</h1><p class="lead">Na primeira vez o app precisa de internet pra achar a sua barraca.</p><button class="cta" onclick="location.reload()">Tentar de novo</button>`);return}}

if(!lojas.length){
 tela(`<h1>Bem-vindo!</h1><p class="lead">Você entrou como <b>${esc(u.email)}</b>.</p>
  <div class="card" style="margin:0 0 14px"><h3>Já tem a barraca no app?</h3><p class="sub">Peça pra quem criou abrir <b>Entenda › Quem pode mexer</b> e colocar o seu e-mail. Depois toque em Tentar de novo.</p><button class="ghost" style="margin-top:12px" onclick="location.reload()">Tentar de novo</button></div>
  <div class="card" style="margin:0"><h3>Ou crie uma barraca nova</h3><span class="chip" style="margin-top:12px"><input id="gnome" value="JJ Espetos" maxlength="60" aria-label="Nome da barraca"></span><button class="cta" id="gcriar">Criar a barraca</button><p class="gmsg" id="gmsg"></p></div>
  <p class="gmsg"><button class="link" style="color:var(--mut)" id="gsair">Entrar com outra conta</button></p>`);
 document.getElementById('gsair').onclick=()=>N.sair();
 document.getElementById('gcriar').onclick=async()=>{const b=document.getElementById('gcriar'),m=document.getElementById('gmsg');b.disabled=true;m.textContent='Criando…';
  try{const l=await N.criarLoja(document.getElementById('gnome').value);N.usarLoja(l);abrir()}catch(e){b.disabled=false;m.className='gmsg bad';m.textContent='Não deu pra criar. Confira a internet e tente de novo.'}};
 return}
const salva=N.lojaSalva();N.usarLoja(lojas.find(l=>l.id===salva)||lojas[0]);
abrir();
})();
