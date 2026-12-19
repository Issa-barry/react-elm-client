jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  router: { back: jest.fn(), push: jest.fn() },
  useLocalSearchParams: () => ({ id: 't1' }),
  useFocusEffect: jest.fn(),
}));

jest.mock('@/shared/contexts/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      primary: '#2563eb', primaryLight: '#dbeafe', background: '#e8edf5', surface: '#ffffff', surfaceAlt: '#f8fafc',
      text: '#020617', textMuted: '#64748b', border: '#e2e8f0',
      danger: '#ef4444', warning: '#f59e0b', success: '#22c55e',
      dangerBg: '#fee2e2', warningBg: '#fef9c3', successBg: '#dcfce7', infoBg: '#eff6ff',
    },
    isDark: false,
  }),
}));

jest.mock('../../hooks/useTransfertDetail');
jest.mock('../../hooks/useTransferts');
jest.mock('../../services/livraison.service', () => ({ livraisonService: { demarrerChargement: jest.fn() } }));

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import TransfertDetailScreen from '../TransfertDetailScreen';
import TransfertsScreen from '../TransfertsScreen';
import { useTransfertDetail } from '../../hooks/useTransfertDetail';
import { useTransferts } from '../../hooks/useTransferts';

const TRANSFERT = {
  id: 't1',
  reference: 'TRF-191226-003',
  statut: 'chargement',
  statut_label: 'En chargement',
  site_source: { id: 's1', nom: 'Source' },
  site_destination: { id: 's2', nom: 'Destination' },
  vehicule: { id: 'v1', nom_vehicule: 'Camion', immatriculation: 'AB-123' },
  equipe: null,
  date_depart_prevue: null,
  date_depart_reelle: null,
  date_arrivee_prevue: null,
  nb_packs_demandes: 80,
  nb_packs_charges: 80,
  notes: null,
  lignes: [{ id: 'l1', produit_nom: 'Bidon', quantite_demandee: 80, quantite_chargee: 80, quantite_recue: null, ecart_type: null, ecart_label: '', ecart: null }],
};

/**
 * Parcours du livreur jusqu'au chargement (ADR 0081, lot 6) : la liste et la fiche s'affichent, et
 * le départ se confirme depuis l'écran de chargement, avec les motifs, jamais sans eux.
 */
describe('écrans des transferts du livreur', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useTransfertDetail as jest.Mock).mockReturnValue({ transfert: TRANSFERT, loading: false, error: null, load: jest.fn(), reload: jest.fn() });
    (useTransferts as jest.Mock).mockReturnValue({ transferts: [TRANSFERT], loading: false, refreshing: false, error: null, load: jest.fn(), refetch: jest.fn() });
  });

  it('la liste affiche les transferts', () => {
    render(<TransfertsScreen />);
    expect(screen.getByText('TRF-191226-003')).toBeTruthy();
  });

  it('la fiche mène au chargement et ne confirme plus le départ sans motif', () => {
    render(<TransfertDetailScreen />);

    expect(screen.queryByText('Confirmer le départ')).toBeNull();
    fireEvent.press(screen.getByText('Valider le chargement'));
    expect(router.push).toHaveBeenCalledWith('/livraisons/t1/chargement');
  });
});
