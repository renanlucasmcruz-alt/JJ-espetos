-- Barraca: cole tudo no Supabase > SQL Editor > New query > Run.
-- Pode rodar de novo sem problema: só cria o que ainda não existe e atualiza as regras.
-- Tudo começa com "barraca_" pra poder dividir o mesmo projeto com outro app sem misturar.

create extension if not exists pgcrypto;

-- ---------- Tabelas ----------

-- Cada barraca. O que está aqui é PÚBLICO (cardápio, nome, chave Pix): o cliente precisa ver.
-- Custos, receitas e caixa NUNCA vêm pra cá: ficam em barraca_dados, que só os donos leem.
create table if not exists public.barraca_lojas (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  nome text not null default 'Minha barraca',
  aberta boolean not null default true,
  aviso text not null default '',
  pix_tipo text not null default '',
  pix_chave text not null default '',
  pix_nome text not null default '',
  pix_cidade text not null default '',
  cardapio jsonb not null default '[]'::jsonb,
  fuso text not null default 'America/Sao_Paulo',
  criado_em timestamptz not null default now()
);

-- Quem pode mexer em cada barraca (pelo e-mail da conta Google).
alter table public.barraca_lojas add column if not exists pix_tipo text not null default '';

create table if not exists public.barraca_membros (
  loja_id uuid not null references public.barraca_lojas on delete cascade,
  email text not null,
  criado_em timestamptz not null default now(),
  primary key (loja_id, email)
);

-- Os números do dono: custos, receitas, caixa, fiado, contas, estoque. Só membros.
create table if not exists public.barraca_dados (
  loja_id uuid not null references public.barraca_lojas on delete cascade,
  chave text not null,
  valor jsonb not null,
  atualizado_em timestamptz not null default now(),
  primary key (loja_id, chave)
);

-- Pedidos dos clientes.
create table if not exists public.barraca_pedidos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.barraca_lojas on delete cascade,
  dia date not null,
  numero int not null,
  cliente text not null default '',
  obs text not null default '',
  itens jsonb not null,
  total numeric(10,2) not null,
  pagamento text not null default 'pix',      -- pix | na_hora
  status text not null default 'novo',        -- novo | pago | pronto | entregue | cancelado
  recebido_como text,                         -- pix | dinheiro | cartao
  lancado boolean not null default false,     -- já entrou no Caixa do dia
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (loja_id, dia, numero)
);
create index if not exists barraca_pedidos_loja_dia on public.barraca_pedidos (loja_id, dia desc);
alter table public.barraca_pedidos add column if not exists cliente_pagou boolean not null default false;

-- ---------- Quem é membro ----------
create or replace function public.barraca_eh_membro(p_loja uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.barraca_membros m
    where m.loja_id = p_loja
      and m.email = lower(coalesce(auth.jwt() ->> 'email', ''))
      and coalesce(auth.jwt() ->> 'email', '') <> ''
  );
$$;

-- ---------- Regras de acesso (RLS) ----------
alter table public.barraca_lojas   enable row level security;
alter table public.barraca_membros enable row level security;
alter table public.barraca_dados   enable row level security;
alter table public.barraca_pedidos enable row level security;

drop policy if exists "lojas: todos veem" on public.barraca_lojas;
create policy "lojas: todos veem" on public.barraca_lojas for select using (true);
drop policy if exists "lojas: membros mudam" on public.barraca_lojas;
create policy "lojas: membros mudam" on public.barraca_lojas for update
  using (public.barraca_eh_membro(id)) with check (public.barraca_eh_membro(id));

drop policy if exists "membros: membros veem" on public.barraca_membros;
create policy "membros: membros veem" on public.barraca_membros for select using (public.barraca_eh_membro(loja_id));
drop policy if exists "membros: membros adicionam" on public.barraca_membros;
create policy "membros: membros adicionam" on public.barraca_membros for insert
  with check (public.barraca_eh_membro(loja_id) and email = lower(email));
drop policy if exists "membros: membros tiram" on public.barraca_membros;
create policy "membros: membros tiram" on public.barraca_membros for delete using (public.barraca_eh_membro(loja_id));

drop policy if exists "dados: só membros" on public.barraca_dados;
create policy "dados: só membros" on public.barraca_dados for all
  using (public.barraca_eh_membro(loja_id)) with check (public.barraca_eh_membro(loja_id));

drop policy if exists "pedidos: membros veem" on public.barraca_pedidos;
create policy "pedidos: membros veem" on public.barraca_pedidos for select using (public.barraca_eh_membro(loja_id));
drop policy if exists "pedidos: membros mudam" on public.barraca_pedidos;
create policy "pedidos: membros mudam" on public.barraca_pedidos for update
  using (public.barraca_eh_membro(loja_id)) with check (public.barraca_eh_membro(loja_id));
drop policy if exists "pedidos: membros apagam" on public.barraca_pedidos;
create policy "pedidos: membros apagam" on public.barraca_pedidos for delete using (public.barraca_eh_membro(loja_id));
-- Cliente não grava direto: só pela função barraca_fazer_pedido, que confere tudo.

-- ---------- Funções ----------

-- Cria a barraca de quem está logado (primeira vez que entra).
create or replace function public.barraca_criar_loja(p_nome text)
returns public.barraca_lojas language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_base text;
  v_loja public.barraca_lojas;
begin
  if auth.uid() is null or v_email = '' then raise exception 'precisa entrar com uma conta'; end if;
  if (select count(*) from public.barraca_membros where email = v_email) >= 5 then
    raise exception 'limite de barracas por conta';
  end if;
  v_base := lower(regexp_replace(translate(coalesce(nullif(trim(p_nome), ''), 'barraca'),
    'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ',
    'aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN'), '[^a-zA-Z0-9]+', '-', 'g'));
  v_base := trim(both '-' from left(v_base, 30));
  if v_base = '' then v_base := 'barraca'; end if;
  insert into public.barraca_lojas (slug, nome)
    values (v_base || '-' || substr(md5(gen_random_uuid()::text), 1, 4), left(coalesce(nullif(trim(p_nome), ''), 'Minha barraca'), 60))
    returning * into v_loja;
  insert into public.barraca_membros (loja_id, email) values (v_loja.id, v_email);
  return v_loja;
end $$;

-- As barracas de quem está logado.
create or replace function public.barraca_minhas_lojas()
returns setof public.barraca_lojas language sql stable security definer set search_path = public as $$
  select l.* from public.barraca_lojas l
  join public.barraca_membros m on m.loja_id = l.id
  where m.email = lower(coalesce(auth.jwt() ->> 'email', '')) and coalesce(auth.jwt() ->> 'email', '') <> ''
  order by l.criado_em;
$$;

-- Cliente faz o pedido. O preço e o total são calculados AQUI, pelo cardápio, nunca pelo celular do cliente.
create or replace function public.barraca_fazer_pedido(p_slug text, p_cliente text, p_obs text, p_itens jsonb, p_pagamento text)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_loja public.barraca_lojas;
  v_dia date;
  v_num int;
  v_itens jsonb := '[]'::jsonb;
  v_total numeric := 0;
  v_linha jsonb;
  v_item jsonb;
  v_qtd int;
  v_id uuid;
begin
  select * into v_loja from public.barraca_lojas where slug = p_slug for update;
  if not found then raise exception 'barraca não encontrada'; end if;
  if not v_loja.aberta then raise exception 'a barraca está fechada agora'; end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 or jsonb_array_length(p_itens) > 30 then
    raise exception 'pedido vazio';
  end if;
  if length(trim(coalesce(p_cliente, ''))) = 0 then raise exception 'coloque seu nome'; end if;
  if (select count(*) from public.barraca_pedidos where loja_id = v_loja.id and criado_em > now() - interval '10 minutes') >= 60 then
    raise exception 'muitos pedidos agora, tente de novo em alguns minutos';
  end if;
  for v_linha in select * from jsonb_array_elements(p_itens) loop
    v_qtd := least(greatest(coalesce((v_linha ->> 'qtd')::int, 0), 0), 99);
    continue when v_qtd = 0;
    select e into v_item from jsonb_array_elements(v_loja.cardapio) e
      where e ->> 'id' = v_linha ->> 'id' and coalesce((e ->> 'on')::boolean, true) limit 1;
    if v_item is null then raise exception 'um item do pedido saiu do cardápio, atualize a página'; end if;
    if coalesce((v_item ->> 'preco')::numeric, 0) <= 0 then raise exception 'item sem preço'; end if;
    v_itens := v_itens || jsonb_build_object('id', v_item ->> 'id', 'nome', v_item ->> 'nome', 'preco', (v_item ->> 'preco')::numeric, 'qtd', v_qtd);
    v_total := v_total + (v_item ->> 'preco')::numeric * v_qtd;
  end loop;
  if jsonb_array_length(v_itens) = 0 then raise exception 'pedido vazio'; end if;
  v_dia := (now() at time zone v_loja.fuso)::date;
  select coalesce(max(numero), 0) + 1 into v_num from public.barraca_pedidos where loja_id = v_loja.id and dia = v_dia;
  insert into public.barraca_pedidos (loja_id, dia, numero, cliente, obs, itens, total, pagamento)
    values (v_loja.id, v_dia, v_num, left(trim(p_cliente), 60), left(trim(coalesce(p_obs, '')), 300), v_itens, v_total,
            case when p_pagamento = 'na_hora' then 'na_hora' else 'pix' end)
    returning id into v_id;
  return json_build_object('id', v_id, 'numero', v_num, 'total', v_total, 'itens', v_itens);
end $$;

-- Cliente acompanha o próprio pedido (precisa do código do pedido, que só ele tem).
create or replace function public.barraca_ver_pedido(p_id uuid)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('id', p.id, 'numero', p.numero, 'status', p.status, 'total', p.total, 'itens', p.itens,
                           'pagamento', p.pagamento, 'cliente', p.cliente, 'cliente_pagou', p.cliente_pagou, 'criado_em', p.criado_em, 'slug', l.slug)
  from public.barraca_pedidos p join public.barraca_lojas l on l.id = p.loja_id where p.id = p_id;
$$;

-- Cliente avisa que já pagou o Pix (só muda esse aviso, nada mais).
create or replace function public.barraca_avisar_pago(p_id uuid)
returns boolean language sql security definer set search_path = public as $$
  update public.barraca_pedidos set cliente_pagou = true, atualizado_em = now()
  where id = p_id and status = 'novo' and pagamento = 'pix' returning true;
$$;
grant execute on function public.barraca_avisar_pago(uuid) to anon, authenticated;

revoke all on function public.barraca_criar_loja(text) from public, anon;
grant execute on function public.barraca_criar_loja(text) to authenticated;
grant execute on function public.barraca_minhas_lojas() to authenticated;
grant execute on function public.barraca_fazer_pedido(text, text, text, jsonb, text) to anon, authenticated;
grant execute on function public.barraca_ver_pedido(uuid) to anon, authenticated;
grant execute on function public.barraca_eh_membro(uuid) to anon, authenticated;

-- ---------- Tempo real (o pedido aparece na hora no celular do dono) ----------
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'barraca_pedidos') then
    alter publication supabase_realtime add table public.barraca_pedidos;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'barraca_dados') then
    alter publication supabase_realtime add table public.barraca_dados;
  end if;
end $$;

-- ---------- Fotos do cardápio ----------
insert into storage.buckets (id, name, public)
  values ('barraca-fotos', 'barraca-fotos', true)
  on conflict (id) do update set public = true;

create or replace function public.barraca_pasta_ok(p_nome text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v text := split_part(p_nome, '/', 1);
begin
  if v !~ '^[0-9a-f-]{36}$' then return false; end if;
  return public.barraca_eh_membro(v::uuid);
end $$;
grant execute on function public.barraca_pasta_ok(text) to authenticated;

drop policy if exists "barraca fotos: membros enviam" on storage.objects;
create policy "barraca fotos: membros enviam" on storage.objects for insert to authenticated
  with check (bucket_id = 'barraca-fotos' and public.barraca_pasta_ok(name));
drop policy if exists "barraca fotos: membros trocam" on storage.objects;
create policy "barraca fotos: membros trocam" on storage.objects for update to authenticated
  using (bucket_id = 'barraca-fotos' and public.barraca_pasta_ok(name));
drop policy if exists "barraca fotos: membros apagam" on storage.objects;
create policy "barraca fotos: membros apagam" on storage.objects for delete to authenticated
  using (bucket_id = 'barraca-fotos' and public.barraca_pasta_ok(name));
