jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  router: { back: jest.fn() },
  useLocalSearchParams: () => ({ id: 't1' }),
}));

jest.mock('@/shared/contexts/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      primary: '#2563eb', primaryLight: '#dbeafe', background: '#e8edf5', surface: '#ffffff',
      text: '#020617', textMuted: '#64748b', border: '#e2e8f0',
      danger: '#ef4444', warning: '#f59e0b', success: '#22c55e',
    },
    isDark: false,
  }),
}));

jest.mock('../../hooks/useTransfertDetail');
jest.mock('../../services/livraison.service', () => ({
  livraisonService: { saisirQuantitesChargees: jest.fn(), confirmerDepart: jest.fn() },
}));

import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import ChargementScreen from '../ChargementScreen';
import { useTransfertDetail } from '../../hooks/useTransfertDetail';
import { livraisonService } from '../../services/livraison.service';
import type { Transfert } from '../../types/transfert.types';

const TRANSFERT = {
  id: 't1',
  reference: 'TRF-191226-002',
  motifs_ecart: {
    chargement_transfert: {
      surplus: [{ value: 'ajout_demande', label: 'Ajout demandé', commentaire_obligatoire: false }],
      manquant: [
        { value: 'casse', label: 'Casse', commentaire_obligatoire: false },
        { value: 'capacite_vehicule', label: 'Capacité du véhicule', commentaire_obligatoire: false },
        { value: 'autre', label: 'Autre', commentaire_obligatoire: false },
      ],
    },
  },
  lignes: [
    {
      id: 'l1', produit_nom: 'Bidon', produit_code: null, quantite_demandee: 80, quantite_chargee: null,
      ecarts: { chargement: { reference: 80, plafond: null, ecart: null }, reception: { reference: null, plafond: null, ecart: null } },
    },
  ],
} as unknown as Transfert;

const alerte = jest.spyOn(Alert, 'alert');
const service = livraisonService as jest.Mocked<typeof livraisonService>;

function confirmerAlerte() {
  const boutons = alerte.mock.calls[alerte.mock.calls.length - 1][2] as { text: string; onPress?: () => void }[];
  boutons.find(b => b.text === 'Confirmer le départ')?.onPress?.();
}

describe('ChargementScreen (ADR 0081, D8 révisée)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useTransfertDetail as jest.Mock).mockReturnValue({ transfert: TRANSFERT, loading: false, error: null, load: jest.fn() });
    service.saisirQuantitesChargees.mockResolvedValue({ ok: true, data: {} });
    service.confirmerDepart.mockResolvedValue({ ok: true, data: {} });
  });

  it('un écart se qualifie d’un seul motif du serveur, qui couvre tout l’écart', async () => {
    render(<ChargementScreen />);
    fireEvent.changeText(screen.getByLabelText('Quantité chargée : Bidon'), '77');
    expect(screen.getByText('Écart -3 · Manquant')).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Motif Casse : Bidon'));
    // Choisir un autre motif remplace le premier : jamais deux motifs sur la ligne.
    fireEvent.press(screen.getByLabelText('Motif Capacité du véhicule : Bidon'));
    expect(screen.queryByText('+ Ajouter un motif')).toBeNull();
    expect(screen.queryByLabelText(/Quantité du motif/)).toBeNull();
    expect(screen.queryByLabelText(/Commentaire du motif/)).toBeNull();

    fireEvent.press(screen.getByText('Valider et partir en livraison'));
    await act(async () => { confirmerAlerte(); });

    expect(service.saisirQuantitesChargees).toHaveBeenCalledWith('t1', [{ id: 'l1', quantite_chargee: 77 }]);
    expect(service.confirmerDepart).toHaveBeenCalledWith(
      't1',
      [{ id: 'l1', ecarts: [{ motif: 'capacite_vehicule', quantite: 3 }] }],
      {}
    );
    expect(router.back).toHaveBeenCalled();
  });

  it('le commentaire général facultatif part avec la confirmation du départ', async () => {
    render(<ChargementScreen />);
    fireEvent.changeText(screen.getByLabelText('Quantité chargée : Bidon'), '80');
    fireEvent.changeText(screen.getByLabelText('Commentaire général du chargement'), '  Départ sous la pluie ');

    fireEvent.press(screen.getByText('Valider et partir en livraison'));
    await act(async () => { confirmerAlerte(); });

    expect(service.confirmerDepart).toHaveBeenCalledWith('t1', [{ id: 'l1', ecarts: [] }], { commentaire: 'Départ sous la pluie' });
  });

  it('un surplus propose les motifs de surplus du serveur', () => {
    render(<ChargementScreen />);
    fireEvent.changeText(screen.getByLabelText('Quantité chargée : Bidon'), '82');

    expect(screen.getByLabelText('Motif Ajout demandé : Bidon')).toBeTruthy();
    expect(screen.queryByLabelText('Motif Casse : Bidon')).toBeNull();
  });

  it('un chargement conforme part sans motif', async () => {
    render(<ChargementScreen />);
    fireEvent.changeText(screen.getByLabelText('Quantité chargée : Bidon'), '80');

    fireEvent.press(screen.getByText('Valider et partir en livraison'));
    await act(async () => { confirmerAlerte(); });

    expect(service.confirmerDepart).toHaveBeenCalledWith('t1', [{ id: 'l1', ecarts: [] }], {});
  });

  it('un écart sans motif est signalé avant l’envoi', () => {
    render(<ChargementScreen />);
    fireEvent.changeText(screen.getByLabelText('Quantité chargée : Bidon'), '78');

    fireEvent.press(screen.getByText('Valider et partir en livraison'));

    expect(alerte).toHaveBeenCalledWith('Chargement incomplet', "« Bidon » : choisissez le motif de l'écart (-2).");
    expect(service.saisirQuantitesChargees).not.toHaveBeenCalled();
  });

  it('« Autre » suffit, sans commentaire (ECLOG-005 révisée)', async () => {
    render(<ChargementScreen />);
    fireEvent.changeText(screen.getByLabelText('Quantité chargée : Bidon'), '78');
    fireEvent.press(screen.getByLabelText('Motif Autre : Bidon'));

    fireEvent.press(screen.getByText('Valider et partir en livraison'));
    await act(async () => { confirmerAlerte(); });

    expect(service.confirmerDepart).toHaveBeenCalledWith('t1', [{ id: 'l1', ecarts: [{ motif: 'autre', quantite: 2 }] }], {});
  });

  it('un double appui ne confirme le départ qu’une fois', async () => {
    let terminer: (v: unknown) => void = () => {};
    service.saisirQuantitesChargees.mockReturnValue(new Promise(r => { terminer = r; }) as never);
    render(<ChargementScreen />);
    fireEvent.changeText(screen.getByLabelText('Quantité chargée : Bidon'), '80');

    fireEvent.press(screen.getByText('Valider et partir en livraison'));
    await act(async () => { confirmerAlerte(); });
    await act(async () => { confirmerAlerte(); });
    await act(async () => { terminer({ ok: true, data: {} }); });

    expect(service.saisirQuantitesChargees).toHaveBeenCalledTimes(1);
    expect(service.confirmerDepart).toHaveBeenCalledTimes(1);
  });

  it('un refus du serveur est affiché et le livreur reste sur l’écran', async () => {
    service.confirmerDepart.mockResolvedValue({ ok: false, error: '« Bidon » : stock insuffisant.' });
    render(<ChargementScreen />);
    fireEvent.changeText(screen.getByLabelText('Quantité chargée : Bidon'), '80');

    fireEvent.press(screen.getByText('Valider et partir en livraison'));
    await act(async () => { confirmerAlerte(); });

    expect(alerte).toHaveBeenLastCalledWith('Départ non confirmé', '« Bidon » : stock insuffisant.');
    expect(router.back).not.toHaveBeenCalled();
  });
});
