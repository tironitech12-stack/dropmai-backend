export const PLANS = [
  { id: 'basico', name: 'Básico', monthlyPriceCents: 14900, products: 500, monthlySales: 500, integrations: 3, freeIntegrations: 1, exclusiveProducts: 0, presaleProducts: 0, api: false },
  { id: 'avancado', name: 'Avançado', monthlyPriceCents: 24900, products: 1000, monthlySales: 1000, integrations: 6, freeIntegrations: 2, exclusiveProducts: 0, presaleProducts: 0, api: true },
  { id: 'premium', name: 'Premium', monthlyPriceCents: 44900, products: 1500, monthlySales: 3000, integrations: 12, freeIntegrations: 3, exclusiveProducts: 50, presaleProducts: 50, api: true },
  { id: 'max', name: 'Max', monthlyPriceCents: 69900, products: 2000, monthlySales: null, integrations: null, freeIntegrations: 4, exclusiveProducts: 200, presaleProducts: 200, api: true },
] as const;
