-- 1. Crie cada pessoa em Authentication > Users > Add user (com e-mail e senha provisória).
-- 2. Troque os e-mails e nomes abaixo, cole em SQL Editor e clique em Run.
--    Não salve os dados reais neste repositório: ele é público.
insert into public.reg_equipe (id, nome, papel, faz_distribuicao, faz_laudo)
select u.id, p.nome, p.papel, p.dist, p.laudo
from (values
  ('gestor@exemplo.com',    'Nome do gestor',            'gestor',    false, false),
  ('tecnico1@exemplo.com',  'Técnico da distribuição',   'tecnico',   true,  false),
  ('tecnico2@exemplo.com',  'Técnico dos laudos',        'tecnico',   false, true),
  ('diretoria@exemplo.com', 'Diretoria',                 'diretoria', false, false)
) as p(email, nome, papel, dist, laudo)
join auth.users u on lower(u.email) = lower(p.email)
on conflict (id) do update set nome = excluded.nome, papel = excluded.papel,
  faz_distribuicao = excluded.faz_distribuicao, faz_laudo = excluded.faz_laudo, ativo = true;
select nome, papel, faz_distribuicao, faz_laudo from public.reg_equipe order by papel;
