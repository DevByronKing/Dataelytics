export interface ElisPlant {
  id: string
  name: string
  uf: string
  cluster: 'co_norte' | 'nordeste'
  isPilot?: boolean
}

/** Unidades reais da Regional CNN (Centro-Oeste, Norte e Nordeste) */
export const CNN_PLANTS: ElisPlant[] = [
  // Eixo Norte & Centro-Oeste
  { id: 'ananindeua', name: 'Ananindeua', uf: 'PA', cluster: 'co_norte', isPilot: true },
  { id: 'anapolis', name: 'Anápolis', uf: 'GO', cluster: 'co_norte' },
  { id: 'brasilia-1', name: 'Brasília 1', uf: 'DF', cluster: 'co_norte' },
  { id: 'brasilia-2', name: 'Brasília 2 - Acqua Flash', uf: 'DF', cluster: 'co_norte' },
  { id: 'cuiaba', name: 'Cuiabá', uf: 'MT', cluster: 'co_norte' },
  { id: 'dourados', name: 'Dourados', uf: 'MS', cluster: 'co_norte' },
  { id: 'palmas', name: 'Palmas', uf: 'TO', cluster: 'co_norte' },

  // Eixo Nordeste
  { id: 'eusebio', name: 'Eusébio', uf: 'CE', cluster: 'nordeste' },
  { id: 'eusebio-confeccao', name: 'Eusébio Confecção', uf: 'CE', cluster: 'nordeste' },
  { id: 'maceio', name: 'Maceió', uf: 'AL', cluster: 'nordeste' },
  { id: 'natal', name: 'Natal', uf: 'RN', cluster: 'nordeste' },
  { id: 'paco-do-lumiar', name: 'Paço do Lumiar', uf: 'MA', cluster: 'nordeste' },
  { id: 'paulista', name: 'Paulista', uf: 'PE', cluster: 'nordeste' },
  { id: 'sauipe-mjo', name: 'Sauípe - MJO', uf: 'BA', cluster: 'nordeste' },
  { id: 'timon', name: 'Timon', uf: 'MA', cluster: 'nordeste' },
]
