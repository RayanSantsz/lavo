const AVATARS: Record<string, string> = {
  "Rafael Costa": "/demo/tecnico-rafael.jpg",
  "Fernanda Alves": "/demo/cliente-fernanda.jpg",
  "Fernanda Souza": "/demo/cliente-fernanda.jpg",
};

/** Fotos de demonstração extraídas da galeria de referência. */
export function demoAvatar(name?: string) {
  if (!name) return undefined;
  return AVATARS[name];
}

export const DEMO_PHOTOS = {
  before: "/demo/antes-cliente.jpg",
  after: "/demo/depois-cliente.jpg",
  beforeSofa: "/demo/antes-sofa.jpg",
  afterSofa: "/demo/depois-sofa.jpg",
  route: "/demo/rota-salvador.jpg",
  catalogSofa: "/demo/catalogo-sofa.jpg",
  reformBefore: "/demo/reforma-antes.jpg",
  reformAfter: "/demo/reforma-depois.jpg",
} as const;
