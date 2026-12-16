-- Permite que usuários autenticados excluam revisões de orçamento
-- Necessário para que o ON DELETE CASCADE funcione ao excluir uma obra,
-- pois o CASCADE executa com o mesmo role (authenticated) e respeita o RLS.
CREATE POLICY IF NOT EXISTS "authenticated_delete_orcamento_revisoes"
  ON public.orcamento_revisoes
  FOR DELETE
  TO authenticated
  USING (true);
