BEGIN;

CREATE TABLE IF NOT EXISTS public.estoque (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  produto TEXT NOT NULL,
  categoria TEXT DEFAULT 'produto_acabado'
    CHECK (categoria IN ('materia_prima', 'produto_acabado', 'insumo', 'embalagem', 'quimico')),
  quantidade NUMERIC(10,2) NOT NULL DEFAULT 0,
  unidade TEXT DEFAULT 'kg' CHECK (unidade IN ('kg', 'un', 'pallet', 'cx', 'litro')),
  estoque_minimo NUMERIC(10,2) NOT NULL DEFAULT 0,
  localizacao TEXT,
  fornecedor TEXT,
  valor_unitario NUMERIC(10,2) DEFAULT 0,
  planta TEXT DEFAULT 'CNN',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.estoque_movimentacoes (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  estoque_id UUID REFERENCES public.estoque(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK (tipo IN ('entrada', 'saida', 'ajuste')),
  quantidade NUMERIC(10,2) NOT NULL,
  observacao TEXT,
  usuario TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_estoque_categoria ON public.estoque(categoria);
CREATE INDEX IF NOT EXISTS idx_estoque_produto ON public.estoque(produto);
CREATE INDEX IF NOT EXISTS idx_estoque_mov_estoque ON public.estoque_movimentacoes(estoque_id);
CREATE INDEX IF NOT EXISTS idx_estoque_mov_created ON public.estoque_movimentacoes(created_at);

ALTER TABLE public.estoque ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.estoque_movimentacoes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.estoque FROM anon, authenticated;
REVOKE ALL ON TABLE public.estoque_movimentacoes FROM anon, authenticated;
GRANT SELECT ON TABLE public.estoque TO anon, authenticated;
GRANT SELECT ON TABLE public.estoque_movimentacoes TO anon, authenticated;
GRANT ALL ON TABLE public.estoque TO service_role;
GRANT ALL ON TABLE public.estoque_movimentacoes TO service_role;

DROP POLICY IF EXISTS "mutate_authenticated" ON public.estoque;
DROP POLICY IF EXISTS "insert_anon" ON public.estoque;
DROP POLICY IF EXISTS "update_anon" ON public.estoque;
DROP POLICY IF EXISTS "delete_anon" ON public.estoque;
DROP POLICY IF EXISTS "mutate_authenticated" ON public.estoque_movimentacoes;
DROP POLICY IF EXISTS "insert_anon" ON public.estoque_movimentacoes;
DROP POLICY IF EXISTS "delete_anon" ON public.estoque_movimentacoes;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'estoque' AND policyname = 'select_anon'
  ) THEN
    CREATE POLICY "select_anon" ON public.estoque
      FOR SELECT TO anon, authenticated USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'estoque_movimentacoes' AND policyname = 'select_anon'
  ) THEN
    CREATE POLICY "select_anon" ON public.estoque_movimentacoes
      FOR SELECT TO anon, authenticated USING (true);
  END IF;

END
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
