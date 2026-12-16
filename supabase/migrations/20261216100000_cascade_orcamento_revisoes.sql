-- Adiciona ON DELETE CASCADE na FK de orcamento_revisoes → orcamentos
-- Isso permite que ao deletar um orcamento (via cascade de obras), as revisões
-- sejam removidas automaticamente pelo banco, sem precisar de permissão RLS extra.

ALTER TABLE public.orcamento_revisoes
  DROP CONSTRAINT IF EXISTS orcamento_revisoes_orcamento_id_fkey;

ALTER TABLE public.orcamento_revisoes
  ADD CONSTRAINT orcamento_revisoes_orcamento_id_fkey
    FOREIGN KEY (orcamento_id)
    REFERENCES public.orcamentos(id)
    ON DELETE CASCADE;
