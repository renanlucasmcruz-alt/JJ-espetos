/* Pix "copia e cola" (BR Code estático com valor), padrão do Banco Central. */
(function(){
const semAcento=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^A-Za-z0-9 .\-]/g,'').trim();
const f=(id,v)=>id+String(v.length).padStart(2,'0')+v;
function crc16(s){let c=0xFFFF;for(let i=0;i<s.length;i++){c^=s.charCodeAt(i)<<8;for(let j=0;j<8;j++)c=c&0x8000?((c<<1)^0x1021)&0xFFFF:(c<<1)&0xFFFF}return c.toString(16).toUpperCase().padStart(4,'0')}
/* Arruma a chave conforme o tipo. Retorna '' se não der pra usar. */
function chave(tipo,k){k=String(k||'').trim();const d=k.replace(/\D/g,'');
 if(tipo==='cpf')return d.length===11?d:'';
 if(tipo==='cnpj')return d.length===14?d:'';
 if(tipo==='telefone'){let n=d;if(n.length===13&&n.startsWith('55'))n=n.slice(2);return n.length===10||n.length===11?'+55'+n:''}
 if(tipo==='email')return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(k)?k.toLowerCase():'';
 if(tipo==='aleatoria')return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(k)?k.toLowerCase():'';
 return ''}
/* Adivinha o tipo pela cara da chave (o dono pode corrigir). */
function tipo(k){k=String(k||'').trim();const d=k.replace(/\D/g,'');
 if(k.includes('@'))return 'email';
 if(/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(k))return 'aleatoria';
 if(k.startsWith('+')||/\(\d\d\)/.test(k))return 'telefone';
 if(d.length===14)return 'cnpj';
 if(d.length===11)return cpfOk(d)?'cpf':'telefone';
 if(d.length===10)return 'telefone';
 return 'cpf'}
function cpfOk(c){if(!/^\d{11}$/.test(c)||/^(\d)\1+$/.test(c))return false;let s=0;for(let i=0;i<9;i++)s+=+c[i]*(10-i);let r=s*10%11%10;if(r!==+c[9])return false;s=0;for(let i=0;i<10;i++)s+=+c[i]*(11-i);return s*10%11%10===+c[10]}
/* Monta o código. valor em reais (número). txid só letras e números. */
function codigo({chave:k,nome,cidade,valor,txid}){
 const ma=f('00','br.gov.bcb.pix')+f('01',k);
 const tx=(String(txid||'').replace(/[^A-Za-z0-9]/g,'').slice(0,25))||'***';
 let s=f('00','01')+f('26',ma)+f('52','0000')+f('53','986');
 if(valor>0)s+=f('54',(Math.round(valor*100)/100).toFixed(2));
 s+=f('58','BR')+f('59',(semAcento(nome)||'RECEBEDOR').slice(0,25).trim().toUpperCase())+f('60',(semAcento(cidade)||'BRASIL').slice(0,15).trim().toUpperCase())+f('62',f('05',tx))+'6304';
 return s+crc16(s)}
/* Desenha o QR Code como SVG (usa vendor/qrcode.js). */
function qrSVG(texto,px){const q=qrcode(0,'M');q.addData(texto);q.make();const n=q.getModuleCount(),m=4,t=n+m*2;let p='';
 for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(q.isDark(r,c))p+=`M${c+m} ${r+m}h1v1h-1z`;
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${t} ${t}" width="${px||240}" height="${px||240}" shape-rendering="crispEdges" role="img" aria-label="QR Code"><rect width="${t}" height="${t}" fill="#fff"/><path d="${p}" fill="#000"/></svg>`}
window.PIX={codigo,chave,tipo,crc16,qrSVG,cpfOk};
})();
