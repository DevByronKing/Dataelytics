export interface ElisPlant {
  id: string
  name: string
  uf: string
  cluster: 'co_norte' | 'nordeste'
  dbValue: string
  isPilot?: boolean
}

/** Opções de escopo de planta (default: Consolidado para incluir registros 'CNN' e por unidade) */
export const PLANT_SCOPES: ElisPlant[] = [
  { id: 'todas', name: 'Consolidado (Todas)', uf: 'CNN', cluster: 'co_norte', dbValue: '' },
  { id: 'cnn', name: 'Planta CNN (Padrão)', uf: 'CNN', cluster: 'co_norte', dbValue: 'CNN' },
]

/** Unidades reais da Regional CNN (Centro-Oeste, Norte e Nordeste) */
export const CNN_PLANTS: ElisPlant[] = [
  ...PLANT_SCOPES,
  // Eixo Norte & Centro-Oeste (7 unidades)
  { id: 'ananindeua', name: 'Ananindeua', uf: 'PA', cluster: 'co_norte', dbValue: 'Ananindeua', isPilot: true },
  { id: 'anapolis', name: 'Anápolis', uf: 'GO', cluster: 'co_norte', dbValue: 'Anápolis' },
  { id: 'brasilia-1', name: 'Brasília 1', uf: 'DF', cluster: 'co_norte', dbValue: 'Brasília 1' },
  { id: 'brasilia-2', name: 'Brasília 2 - Acqua Flash', uf: 'DF', cluster: 'co_norte', dbValue: 'Brasília 2 - Acqua Flash' },
  { id: 'cuiaba', name: 'Cuiabá', uf: 'MT', cluster: 'co_norte', dbValue: 'Cuiabá' },
  { id: 'dourados', name: 'Dourados', uf: 'MS', cluster: 'co_norte', dbValue: 'Dourados' },
  { id: 'palmas', name: 'Palmas', uf: 'TO', cluster: 'co_norte', dbValue: 'Palmas' },

  // Eixo Nordeste (8 unidades)
  { id: 'eusebio', name: 'Eusébio', uf: 'CE', cluster: 'nordeste', dbValue: 'Eusébio' },
  { id: 'eusebio-confeccao', name: 'Eusébio Confecção', uf: 'CE', cluster: 'nordeste', dbValue: 'Eusébio Confecção' },
  { id: 'maceio', name: 'Maceió', uf: 'AL', cluster: 'nordeste', dbValue: 'Maceió' },
  { id: 'natal', name: 'Natal', uf: 'RN', cluster: 'nordeste', dbValue: 'Natal' },
  { id: 'paco-do-lumiar', name: 'Paço do Lumiar', uf: 'MA', cluster: 'nordeste', dbValue: 'Paço do Lumiar' },
  { id: 'paulista', name: 'Paulista', uf: 'PE', cluster: 'nordeste', dbValue: 'Paulista' },
  { id: 'sauipe-mjo', name: 'Sauípe - MJO', uf: 'BA', cluster: 'nordeste', dbValue: 'Sauípe - MJO' },
  { id: 'timon', name: 'Timon', uf: 'MA', cluster: 'nordeste', dbValue: 'Timon' },
]
