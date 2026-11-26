-- Migração 2: botão "Já paguei" do cliente. Rode uma vez no SQL Editor.

-- Cliente avisa que já pagou o Pix (só muda esse aviso, nada mais).
alter table public.barraca_pedidos add column if not exists cliente_pagou boolean not null default false;
create or replace function public.barraca_avisar_pago(p_id uuid)
returns boolean language sql security definer set search_path = public as $$
  update public.barraca_pedidos set cliente_pagou = true, atualizado_em = now()
  where id = p_id and status = 'novo' and pagamento = 'pix' returning true;
$$;
grant execute on function public.barraca_avisar_pago(uuid) to anon, authenticated;

create or replace function public.barraca_ver_pedido(p_id uuid)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('id', p.id, 'numero', p.numero, 'status', p.status, 'total', p.total, 'itens', p.itens,
                           'pagamento', p.pagamento, 'cliente', p.cliente, 'cliente_pagou', p.cliente_pagou, 'criado_em', p.criado_em, 'slug', l.slug)
  from public.barraca_pedidos p join public.barraca_lojas l on l.id = p.loja_id where p.id = p_id;
$$;
