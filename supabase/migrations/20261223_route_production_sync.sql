ALTER TABLE producao_diaria
  ADD COLUMN IF NOT EXISTS expedicao_id UUID REFERENCES expedicao_diaria(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_producao_expedicao
  ON producao_diaria(expedicao_id);

CREATE OR REPLACE FUNCTION sync_expedicao_producao_saida()
RETURNS TRIGGER AS $$
DECLARE
  shipped_weight NUMERIC(10,2);
BEGIN
  shipped_weight := COALESCE(NEW.peso_expedido_kg, NEW.peso_previsto_kg, 0);
  IF NEW.status = 'concluido' THEN
    UPDATE producao_diaria SET
      data = NEW.data,
      cliente = NEW.cliente,
      peso_kg = shipped_weight,
      turno = COALESCE(NEW.turno, 'manha'),
      planta = COALESCE(NEW.planta, 'CNN'),
      origem = 'api'
    WHERE expedicao_id = NEW.id;
    IF NOT FOUND THEN
      UPDATE producao_diaria SET
        expedicao_id = NEW.id,
        data = NEW.data,
        cliente = NEW.cliente,
        peso_kg = shipped_weight,
        turno = COALESCE(NEW.turno, 'manha'),
        planta = COALESCE(NEW.planta, 'CNN'),
        origem = 'api'
      WHERE id = (
        SELECT id FROM producao_diaria
        WHERE expedicao_id IS NULL
          AND data = NEW.data
          AND cliente = NEW.cliente
          AND tipo = 'saida'
          AND peso_kg = shipped_weight
        ORDER BY created_at
        LIMIT 1
      );
    END IF;
    IF NOT FOUND THEN
      INSERT INTO producao_diaria (expedicao_id, data, cliente, tipo, peso_kg, turno, planta, origem)
      VALUES (
        NEW.id, NEW.data, NEW.cliente, 'saida', shipped_weight,
        COALESCE(NEW.turno, 'manha'), COALESCE(NEW.planta, 'CNN'), 'api'
      )
      ON CONFLICT (expedicao_id) DO UPDATE SET
        data = EXCLUDED.data,
        cliente = EXCLUDED.cliente,
        peso_kg = EXCLUDED.peso_kg,
        turno = EXCLUDED.turno,
        planta = EXCLUDED.planta,
        origem = EXCLUDED.origem;
    END IF;
  ELSIF OLD.status = 'concluido' THEN
    DELETE FROM producao_diaria WHERE expedicao_id = OLD.id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS sync_expedicao_producao_saida ON expedicao_diaria;
CREATE TRIGGER sync_expedicao_producao_saida
  AFTER UPDATE ON expedicao_diaria
  FOR EACH ROW EXECUTE FUNCTION sync_expedicao_producao_saida();
