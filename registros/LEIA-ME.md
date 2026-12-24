# Registros da Eletrônica

Registro de inspeções, laudos (com RATE) e atendimentos, com histórico e indicadores.

Endereço: https://joaooliveira201060-lang.github.io/gestao-eletronica/registros/

Com `config.js` em branco, o sistema abre em modo de teste e os dados ficam só no aparelho de quem usa. Para toda a equipe alimentar a mesma base, siga os passos abaixo uma única vez. Os nomes dos menus do Supabase podem mudar.

## Ligar os dados da equipe

1. Crie um projeto em https://supabase.com, de preferência na região de São Paulo.
2. Em **SQL Editor**, cole todo o conteúdo de `instalar_banco.sql` e clique em **Run**.
3. Em **Authentication**, desligue a opção que permite novos cadastros (*Allow new users to sign up*).
4. Em **Authentication > Users > Add user**, crie cada pessoa com e-mail e senha provisória, com a confirmação automática marcada (*Auto Confirm User*).
5. Em **SQL Editor**, cole `cadastrar_equipe.sql`, troque os e-mails e os nomes e clique em **Run**.
6. Nas configurações do projeto, copie a **Project URL** e a **Publishable key** para `config.js`.

## Perfis

| Perfil | O que pode fazer |
| --- | --- |
| gestor | Registrar, editar, anular e autorizar a liberação |
| tecnico | Registrar, editar, anular e preencher o RATE |
| diretoria | Somente consultar |

O banco de dados aplica essas regras: quem não está na equipe não vê nenhum dado, quem executa a produção não inspeciona, registro liberado não é alterado e nenhum registro é apagado.

## Cuidados

- Este repositório é público. Não envie dados de clientes, nomes, e-mails, senhas nem a chave secreta (*secret* ou *service_role*).
- Confirme com a TI antes de registrar dados reais de clientes no Supabase.
