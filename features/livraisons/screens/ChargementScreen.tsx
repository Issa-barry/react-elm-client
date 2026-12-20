import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/shared/contexts/ThemeContext';
import { MotifEcart } from '../components/MotifEcart';
import {
  commentaireEnvoye,
  ecartDe,
  ecartsEnvoyes,
  erreursLigne,
  libelleSens,
  optionsPour,
  sensDe,
} from '../lib/ecarts';
import { livraisonService } from '../services/livraison.service';
import { useTransfertDetail } from '../hooks/useTransfertDetail';
import type { TransfertLigne } from '../types/transfert.types';

const ETAPE = 'chargement_transfert';

interface LigneState {
  quantite_chargee: string;
  /** Seul motif de l'écart (D8 révisée) ; null tant qu'aucun n'est choisi. */
  motif: string | null;
}

function article(ligne: TransfertLigne): string {
  return ligne.produit_nom ?? 'Produit';
}

/**
 * Chargement d'un transfert par le livreur (ADR 0081) : la quantité chargée de chaque ligne et, en
 * cas d'écart avec la demande, un seul motif choisi parmi ceux du serveur (D8 révisée le
 * 20/12/2026), sans commentaire par ligne. Un commentaire général facultatif, après les lignes, est
 * enregistré dans la trace du chargement. Les quantités sont enregistrées puis le départ est
 * confirmé avec les motifs, en une seule action.
 */
export default function ChargementScreen() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { transfert, loading, error, load } = useTransfertDetail(id ?? '');
  const [lignesState, setLignesState] = useState<Record<string, LigneState>>({});
  const [commentaire, setCommentaire] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const enCours = useRef(false);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (transfert) {
      const init: Record<string, LigneState> = {};
      transfert.lignes.forEach(l => {
        init[l.id] = {
          quantite_chargee: l.quantite_chargee != null ? String(l.quantite_chargee) : '',
          motif: null,
        };
      });
      setLignesState(init);
    }
  }, [transfert]);

  const reference = useCallback(
    (l: TransfertLigne) => l.ecarts?.chargement.reference ?? l.quantite_demandee ?? null,
    []
  );

  const modifierQuantite = useCallback((ligne: TransfertLigne, valeur: string) => {
    setLignesState(prev => {
      const actuel = prev[ligne.id];
      const avant = ecartDe(actuel.quantite_chargee, reference(ligne));
      const apres = ecartDe(valeur, reference(ligne));
      // Le sens change : les motifs proposés aussi, le motif choisi est retiré.
      const memeSens = avant !== null && apres !== null && sensDe(avant) === sensDe(apres);
      return { ...prev, [ligne.id]: { quantite_chargee: valeur, motif: memeSens ? actuel.motif : null } };
    });
  }, [reference]);

  const toutesSaisies = useMemo(() => {
    if (!transfert || transfert.lignes.length === 0) return false;
    return transfert.lignes.every(l => /^\d+$/.test(lignesState[l.id]?.quantite_chargee.trim() ?? ''));
  }, [transfert, lignesState]);

  const envoyer = useCallback(async () => {
    if (!transfert || enCours.current) return;
    enCours.current = true;
    setEnvoi(true);

    const quantites = transfert.lignes.map(l => ({ id: l.id, quantite_chargee: Number(lignesState[l.id].quantite_chargee) }));
    const lignes = transfert.lignes.map(l => ({
      id: l.id,
      ecarts: ecartsEnvoyes(ecartDe(lignesState[l.id].quantite_chargee, reference(l)), lignesState[l.id].motif),
    }));

    const saisie = await livraisonService.saisirQuantitesChargees(id ?? '', quantites);
    const result = saisie.ok
      ? await livraisonService.confirmerDepart(id ?? '', lignes, commentaireEnvoye(commentaire))
      : saisie;

    enCours.current = false;
    setEnvoi(false);
    if (result.ok) {
      router.back();
    } else {
      Alert.alert('Départ non confirmé', result.error);
    }
  }, [transfert, lignesState, commentaire, id, reference]);

  const handleValider = useCallback(() => {
    if (!transfert || enCours.current) return;
    const erreurs = transfert.lignes.flatMap(l => {
      const etat = lignesState[l.id];
      return erreursLigne(article(l), {
        saisie: etat.quantite_chargee,
        reference: reference(l),
        plafond: l.ecarts?.chargement.plafond,
        motif: etat.motif,
        options: optionsPour(transfert.motifs_ecart, ETAPE, ecartDe(etat.quantite_chargee, reference(l))),
      });
    });
    if (erreurs.length > 0) {
      Alert.alert('Chargement incomplet', erreurs.join('\n'));
      return;
    }
    Alert.alert(
      'Valider et partir en livraison',
      'Confirmer les quantités chargées et le départ du véhicule ?',
      [
        { text: 'Annuler', style: 'cancel' },
        { text: 'Confirmer le départ', onPress: () => { envoyer(); } },
      ]
    );
  }, [transfert, lignesState, envoyer, reference]);

  const styles = useMemo(() => makeStyles(colors), [colors]);

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Stack.Screen options={{ headerShown: false }} />
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={[styles.backLabel, { color: colors.primary }]}>‹ Retour</Text>
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Chargement</Text>
        <View style={styles.headerSpacer} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} size="large" />
        </View>
      ) : error || !transfert ? (
        <View style={styles.center}>
          <Text style={{ color: colors.danger }}>{error ?? 'Erreur chargement.'}</Text>
          <TouchableOpacity onPress={load} style={[styles.btn, { backgroundColor: colors.primary }]}>
            <Text style={styles.btnText}>Réessayer</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 100 }]}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>
              {transfert.reference} · Saisir les quantités chargées
            </Text>
            <Text style={[styles.consigne, { color: colors.textMuted }]}>
              Saisissez la quantité réellement chargée (0 si rien n&apos;a été chargé). Si elle diffère de la
              demande, choisissez le motif de l&apos;écart (un seul motif par ligne).
            </Text>

            {transfert.lignes.map((ligne: TransfertLigne) => {
              const ls = lignesState[ligne.id];
              if (!ls) return null;
              const ecart = ecartDe(ls.quantite_chargee, reference(ligne));
              const options = optionsPour(transfert.motifs_ecart, ETAPE, ecart);
              return (
                <View
                  key={ligne.id}
                  style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
                >
                  <View style={styles.cardTop}>
                    <Text style={[styles.produitNom, { color: colors.text }]} numberOfLines={2}>
                      {article(ligne)}
                    </Text>
                    {ligne.produit_code ? (
                      <Text style={[styles.produitCode, { color: colors.textMuted }]}>
                        {ligne.produit_code}
                      </Text>
                    ) : null}
                  </View>

                  <View style={styles.qtyRow}>
                    <Text style={[styles.demande, { color: colors.textMuted }]}>
                      Demandé : {reference(ligne) ?? '—'}
                    </Text>
                    <View style={[styles.inputWrap, { borderColor: colors.border, backgroundColor: colors.background }]}>
                      <TextInput
                        accessibilityLabel={`Quantité chargée : ${article(ligne)}`}
                        style={[styles.input, { color: colors.text }]}
                        value={ls.quantite_chargee}
                        onChangeText={v => modifierQuantite(ligne, v.replace(/[^0-9]/g, ''))}
                        keyboardType="numeric"
                        placeholder="0"
                        placeholderTextColor={colors.textMuted}
                        maxLength={6}
                        editable={!envoi}
                      />
                    </View>
                  </View>

                  {ecart !== null && (
                    <Text style={[styles.sens, { color: ecart === 0 ? colors.success : colors.warning }]}>
                      {ecart === 0 ? 'Conforme' : `Écart ${ecart > 0 ? '+' : ''}${ecart} · ${libelleSens(sensDe(ecart))}`}
                    </Text>
                  )}

                  {ecart !== null && ecart !== 0 && (
                    options.length > 0 ? (
                      <MotifEcart
                        article={article(ligne)}
                        options={options}
                        motif={ls.motif}
                        onChange={motif => setLignesState(prev => ({ ...prev, [ligne.id]: { ...prev[ligne.id], motif } }))}
                        disabled={envoi}
                      />
                    ) : (
                      <Text style={{ color: colors.danger, fontSize: 12 }}>
                        Motifs indisponibles : rouvrez le transfert.
                      </Text>
                    )
                  )}
                </View>
              );
            })}

            <View style={[styles.commentaireBloc, { borderTopColor: colors.border }]}>
              <Text style={[styles.commentaireLabel, { color: colors.text }]}>
                Commentaire général <Text style={{ color: colors.textMuted, fontWeight: '400' }}>(facultatif)</Text>
              </Text>
              <TextInput
                accessibilityLabel="Commentaire général du chargement"
                style={[styles.commentaire, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]}
                value={commentaire}
                onChangeText={setCommentaire}
                placeholder="Remarque sur l'ensemble du chargement…"
                placeholderTextColor={colors.textMuted}
                maxLength={500}
                multiline
                editable={!envoi}
              />
            </View>
          </ScrollView>

          <View style={[styles.footer, { borderTopColor: colors.border, paddingBottom: insets.bottom + 12 }]}>
            <TouchableOpacity
              accessibilityRole="button"
              style={[styles.btn, { backgroundColor: colors.primary, opacity: !toutesSaisies || envoi ? 0.5 : 1 }]}
              onPress={handleValider}
              disabled={!toutesSaisies || envoi}
              activeOpacity={0.8}
            >
              {envoi ? (
                <View style={styles.btnContenu}>
                  <ActivityIndicator color="#fff" size="small" />
                  <Text style={styles.btnText}>Enregistrement…</Text>
                </View>
              ) : (
                <Text style={styles.btnText}>Valider et partir en livraison</Text>
              )}
            </TouchableOpacity>
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    root:    { flex: 1, backgroundColor: colors.background },
    scroll:  { flex: 1 },
    content: { padding: 16, gap: 12 },
    center:  { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },

    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
    },
    backBtn:      { minWidth: 60 },
    backLabel:    { fontSize: 17 },
    headerTitle:  { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
    headerSpacer: { minWidth: 60 },

    subtitle: { fontSize: 13, marginBottom: 4 },
    consigne: { fontSize: 12, lineHeight: 17 },

    card: {
      borderRadius: 14,
      borderWidth: StyleSheet.hairlineWidth,
      padding: 14,
      gap: 10,
    },
    cardTop:    { gap: 2 },
    produitNom: { fontSize: 15, fontWeight: '600' },
    produitCode: { fontSize: 12 },
    sens:       { fontSize: 13, fontWeight: '700' },

    qtyRow:  { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    demande: { fontSize: 13 },
    inputWrap: {
      borderWidth: 1,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 8,
      minWidth: 80,
      alignItems: 'center',
    },
    input: { fontSize: 18, fontWeight: '700', textAlign: 'center', minWidth: 60 },

    commentaireBloc:  { gap: 6, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
    commentaireLabel: { fontSize: 13, fontWeight: '600' },
    commentaire: {
      borderWidth: 1,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      minHeight: 64,
      fontSize: 14,
      textAlignVertical: 'top',
    },

    footer: { padding: 16, borderTopWidth: StyleSheet.hairlineWidth },
    btn:     { borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
    btnContenu: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  });
}
