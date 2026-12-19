export type StatutTransfert =
  | 'brouillon'
  | 'chargement'
  | 'transit'
  | 'reception'
  | 'cloture'
  | 'annule';

/** Type d'écart affiché sur une ligne (sens calculé par le serveur ; casse et perte : anciennes saisies). */
export type TypeEcart = 'conforme' | 'casse' | 'perte' | 'surplus' | 'manquant';

/** Sens d'un écart, toujours calculé à partir des quantités (ADR 0081). */
export type SensEcart = 'conforme' | 'surplus' | 'manquant';

/** Motif proposé par le serveur pour une étape et un sens (ADR 0081, lot 6). */
export interface MotifEcartOption {
  value: string;
  label: string;
  commentaire_obligatoire: boolean;
}

/** Catalogue du serveur : étape (`chargement_transfert`, `reception_transfert`) → sens → motifs. */
export type MotifsEcart = Record<string, { surplus: MotifEcartOption[]; manquant: MotifEcartOption[] }>;

/** Écart validé d'une étape, tel qu'enregistré au journal du serveur. */
export interface EcartEnregistre {
  sens: SensEcart;
  sens_label: string;
  quantite_saisie: number;
  ecart: number;
  motifs: { motif: string; label: string; quantite: number; commentaire: string | null }[];
  excedent: { quantite: number; commentaire: string | null } | null;
}

/** Référence et plafond calculés par le serveur pour une étape, et l'écart déjà validé. */
export interface EcartsEtape {
  reference: number | null;
  plafond: number | null;
  ecart: EcartEnregistre | null;
}

export interface TransfertLigne {
  id: string;
  produit_id: string;
  produit_nom: string | null;
  produit_code: string | null;
  produit_image_url: string | null;
  quantite_demandee: number;
  quantite_chargee: number | null;
  quantite_recue: number | null;
  quantite_retournee?: number;
  ecart_type: TypeEcart | null;
  ecart_label: string;
  ecart: number | null;
  ecart_motif: string | null;
  reception_complete: boolean;
  /** Présent dans le détail d'un transfert seulement. */
  ecarts?: { chargement: EcartsEtape; reception: EcartsEtape } | null;
}

export interface Transfert {
  id: string;
  reference: string;
  statut: StatutTransfert;
  statut_label: string;
  statut_color: string;
  site_source: { id: string; nom: string };
  site_destination: { id: string; nom: string };
  vehicule: { id: string; nom_vehicule: string; immatriculation: string } | null;
  equipe: { id: string; nom: string } | null;
  date_depart_prevue: string | null;
  date_depart_reelle: string | null;
  date_arrivee_prevue: string | null;
  date_arrivee_reelle: string | null;
  notes: string | null;
  nb_packs_demandes: number | null;
  nb_packs_charges: number | null;
  nb_packs_recus: number | null;
  lignes: TransfertLigne[];
  validation_reception: 'accord' | 'refus' | null;
  validation_motif: string | null;
  /** Motifs proposés, présents dans le détail d'un transfert seulement. */
  motifs_ecart?: MotifsEcart;
  created_at: string;
}
