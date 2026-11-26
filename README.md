# JJ Espetos

App da barraca: custos, preços, caixa, fiado, estoque e relatório (área do dono, com login) e cardápio com pedido e Pix (área do cliente, link público).

## Como está organizado
- `index.html`: app do dono (login com Google ou link no e-mail). Instala pelo navegador.
- `pedir.html`: cardápio do cliente, aberto em `/pedir/<nome-da-barraca>`. Sem login. Só lê o cardápio público.
- `js/config.js`: endereço e chave **pública** do Supabase.
- `js/nuvem.js`: login, dados do dono, pedidos e fotos (Supabase).
- `js/entrada.js`: tela de entrada e criação da barraca.
- `js/pix.js`: gera o Pix copia e cola (BR Code) com o valor e o QR Code.
- `supabase/schema.sql`: tabelas e regras de segurança. Cole no Supabase > SQL Editor e rode (pode rodar de novo).
- `manifest.webmanifest`, `sw.js`, `icons/`: o que faz o site virar app instalável.
- `netlify.toml`: configuração do Netlify (o link `/pedir/...` e o cache).

## Segurança
- O cliente só consegue ler `barraca_lojas` (nome, cardápio, chave Pix) e fazer pedido pela função `barraca_fazer_pedido`, que calcula o preço pelo cardápio.
- Custos, receitas, caixa, fiado e contas ficam em `barraca_dados`, que só os e-mails em `barraca_membros` leem.

## Publicar
O Vercel (ou o Netlify) publica sozinho a cada mudança no GitHub (não tem build). As duas configurações já estão aqui: `vercel.json` e `netlify.toml`.
No Supabase > Authentication > URL Configuration, o **Site URL** precisa ser o endereço do site publicado.
