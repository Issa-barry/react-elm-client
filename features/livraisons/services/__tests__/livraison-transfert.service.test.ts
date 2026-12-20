/**
 * Chargement d'un transfert par le livreur (ADR 0081, lot 6) : les quantités s'enregistrent sans
 * motif, puis le départ est confirmé avec les motifs de chaque écart.
 */
describe('livraisonService – chargement d’un transfert', () => {
  let svc: typeof import('../livraison.service').livraisonService;

  beforeAll(() => {
    process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
    jest.resetModules();
    jest.doMock('@/features/auth/services/secure-storage.service', () => ({
      secureStorage: { getToken: jest.fn().mockResolvedValue('test-token') },
    }));
    svc = require('../livraison.service').livraisonService;
  });

  afterAll(() => {
    delete process.env.EXPO_PUBLIC_API_URL;
    jest.resetModules();
  });

  beforeEach(() => {
    global.fetch = jest.fn();
  });

  function appel(): { url: string; init: RequestInit & { body?: string } } {
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    return { url, init };
  }

  it('enregistre seulement les quantités chargées', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });

    await svc.saisirQuantitesChargees('t1', [{ id: 'l1', quantite_chargee: 97 }]);

    const { url, init } = appel();
    expect(url).toBe('http://api.test/api/v1/mobile/livraisons-transferts/t1/quantites-chargees');
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body as string)).toEqual({ lignes: [{ id: 'l1', quantite_chargee: 97 }] });
  });

  it('confirme le départ avec le motif unique de chaque écart', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
    const lignes = [
      { id: 'l1', ecarts: [{ motif: 'casse', quantite: 3 }] },
      { id: 'l2', ecarts: [] },
    ];

    const result = await svc.confirmerDepart('t1', lignes);

    expect(result.ok).toBe(true);
    const { url, init } = appel();
    expect(url).toBe('http://api.test/api/v1/mobile/livraisons-transferts/t1/confirmer-depart');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ lignes });
  });

  it('envoie le commentaire général à côté des lignes', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
    const lignes = [{ id: 'l1', ecarts: [] }];

    await svc.confirmerDepart('t1', lignes, { commentaire: 'Départ sous la pluie' });

    expect(JSON.parse(appel().init.body as string)).toEqual({ lignes, commentaire: 'Départ sous la pluie' });
  });

  it('remonte le message et le code d’un refus du serveur', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 422,
      json: async () => ({ message: 'Mettez à jour l’application.', code: 'application_a_mettre_a_jour' }),
    });

    const result = await svc.confirmerDepart('t1', []);

    expect(result).toEqual({ ok: false, error: 'Mettez à jour l’application.', code: 'application_a_mettre_a_jour' });
  });
});
