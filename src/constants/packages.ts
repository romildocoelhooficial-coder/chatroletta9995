export type AccessPackageId =
  | 'pacote_01_gratuito'
  | 'pacote_02_boas_vindas'
  | 'pacote_03_premium'
  | 'pacote_04_professor';

export type WorldRegionId =
  | 'america_norte'
  | 'america_sul'
  | 'europa'
  | 'africa'
  | 'asia'
  | 'oceania';

export type TeachSubject = 'idiomas' | 'musica' | 'outros';

export interface AccessPackageConfig {
  id: AccessPackageId;
  shortName: string;
  name: string;
  priceLabel: string;
  durationSeconds: number;
  durationLabel: string;
  canChooseRegion: boolean;
  canChooseGender: boolean;
  canReceivePixOnVideo: boolean;
  description: string;
  badgeClass: string;
}

export const ACCESS_PACKAGES: Record<AccessPackageId, AccessPackageConfig> = {
  pacote_01_gratuito: {
    id: 'pacote_01_gratuito',
    shortName: 'Pacote 01 • Gratuito',
    name: 'Pacote 01 - Gratuito',
    priceLabel: 'Gratuito',
    durationSeconds: 60,
    durationLabel: '1 min por interação',
    canChooseRegion: false,
    canChooseGender: false,
    canReceivePixOnVideo: false,
    description: 'Limita as interações em 1 minuto e derruba a conexão automaticamente ao término.',
    badgeClass: 'bg-zinc-700/60 text-zinc-200 border-zinc-600/60',
  },
  pacote_02_boas_vindas: {
    id: 'pacote_02_boas_vindas',
    shortName: 'Pacote 02 • Boas Vindas',
    name: 'Pacote 02 - Boas Vindas',
    priceLabel: 'R$ 29,90 no Pix',
    durationSeconds: 900,
    durationLabel: '15 min por interação',
    canChooseRegion: false,
    canChooseGender: false,
    canReceivePixOnVideo: false,
    description: 'R$ 29,90 no Pix. Sem direito a escolher região ou gênero na roleta.',
    badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  },
  pacote_03_premium: {
    id: 'pacote_03_premium',
    shortName: 'Pacote 03 • Região & Gênero',
    name: 'Pacote 03 - Região, Gênero e 30 min',
    priceLabel: 'R$ 39,90 / mês',
    durationSeconds: 1800,
    durationLabel: '30 min por interação',
    canChooseRegion: true,
    canChooseGender: true,
    canReceivePixOnVideo: false,
    description: 'R$ 39,90 por mês. Permite escolher região no planisfério, filtrar por gênero e até 30 minutos de interação.',
    badgeClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
  },
  pacote_04_professor: {
    id: 'pacote_04_professor',
    shortName: 'Pacote 04 • Profissional Aulas',
    name: 'Pacote 04 - Uso Profissional (Aulas)',
    priceLabel: 'R$ 59,90 / mês',
    durationSeconds: 3600,
    durationLabel: '60 min por aula',
    canChooseRegion: true,
    canChooseGender: true,
    canReceivePixOnVideo: true,
    description:
      'R$ 59,90 por mês. Duração da aula de 60 minutos, escolha de região/gênero, QR Code Pix sobre o vídeo e envio de dados bancários ao aluno.',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  },
};

export const ACCESS_PACKAGE_LIST: AccessPackageConfig[] = [
  ACCESS_PACKAGES.pacote_01_gratuito,
  ACCESS_PACKAGES.pacote_02_boas_vindas,
  ACCESS_PACKAGES.pacote_03_premium,
  ACCESS_PACKAGES.pacote_04_professor,
];

export interface WorldRegionConfig {
  id: WorldRegionId;
  label: string;
  shortLabel: string;
  // Percentages relative to the cropped 631x445 map container
  box: {
    left: string;
    top: string;
    width: string;
    height: string;
  };
  pin: {
    left: string;
    top: string;
  };
}

export const WORLD_REGIONS: WorldRegionConfig[] = [
  {
    id: 'america_norte',
    label: 'América do Norte',
    shortLabel: 'Am. Norte',
    box: { left: '3%', top: '7%', width: '39%', height: '40%' },
    pin: { left: '19%', top: '27%' },
  },
  {
    id: 'america_sul',
    label: 'América do Sul',
    shortLabel: 'Am. Sul',
    box: { left: '19%', top: '48%', width: '17%', height: '38%' },
    pin: { left: '28%', top: '63%' },
  },
  {
    id: 'europa',
    label: 'Europa',
    shortLabel: 'Europa',
    box: { left: '43%', top: '10%', width: '15%', height: '22%' },
    pin: { left: '50%', top: '21%' },
  },
  {
    id: 'africa',
    label: 'África',
    shortLabel: 'África',
    box: { left: '40%', top: '33%', width: '21%', height: '42%' },
    pin: { left: '51%', top: '53%' },
  },
  {
    id: 'asia',
    label: 'Ásia',
    shortLabel: 'Ásia',
    box: { left: '58%', top: '9%', width: '36%', height: '46%' },
    pin: { left: '75%', top: '31%' },
  },
  {
    id: 'oceania',
    label: 'Oceania',
    shortLabel: 'Oceania',
    box: { left: '77%', top: '57%', width: '20%', height: '27%' },
    pin: { left: '86%', top: '70%' },
  },
];

export const TEACH_SUBJECT_LABELS: Record<TeachSubject, string> = {
  idiomas: 'Idiomas',
  musica: 'Música',
  outros: 'Outros',
};

export function inferRegionFromCountry(country?: string, explicitRegion?: WorldRegionId | string): WorldRegionId {
  const validRegions: WorldRegionId[] = [
    'america_norte',
    'america_sul',
    'europa',
    'africa',
    'asia',
    'oceania',
  ];
  if (explicitRegion && validRegions.includes(explicitRegion as WorldRegionId)) {
    return explicitRegion as WorldRegionId;
  }

  const c = (country || '').toLowerCase();
  if (
    c.includes('estados unidos') ||
    c.includes('eua') ||
    c.includes('usa') ||
    c.includes('canad') ||
    c.includes('méxico') ||
    c.includes('mexico') ||
    c.includes('américa do norte') ||
    c.includes('america do norte')
  ) {
    return 'america_norte';
  }
  if (
    c.includes('portugal') ||
    c.includes('espanha') ||
    c.includes('alemanha') ||
    c.includes('frança') ||
    c.includes('franca') ||
    c.includes('itália') ||
    c.includes('italia') ||
    c.includes('reino unido') ||
    c.includes('europa')
  ) {
    return 'europa';
  }
  if (
    c.includes('angola') ||
    c.includes('moçambique') ||
    c.includes('mocambique') ||
    c.includes('áfrica') ||
    c.includes('africa') ||
    c.includes('nigéria') ||
    c.includes('egito')
  ) {
    return 'africa';
  }
  if (
    c.includes('japão') ||
    c.includes('japao') ||
    c.includes('china') ||
    c.includes('índia') ||
    c.includes('india') ||
    c.includes('coreia') ||
    c.includes('ásia') ||
    c.includes('asia') ||
    c.includes('rússia') ||
    c.includes('russia')
  ) {
    return 'asia';
  }
  if (
    c.includes('austrália') ||
    c.includes('australia') ||
    c.includes('nova zelândia') ||
    c.includes('nova zelandia') ||
    c.includes('oceania')
  ) {
    return 'oceania';
  }
  // Default for Brasil / Argentina / Chile / Colômbia / South America / Global fallback
  return 'america_sul';
}

export function getPackageConfig(packageId?: string | null): AccessPackageConfig {
  if (packageId && packageId in ACCESS_PACKAGES) {
    return ACCESS_PACKAGES[packageId as AccessPackageId];
  }
  return ACCESS_PACKAGES.pacote_01_gratuito;
}

export function getRegionLabel(regionId?: string | null): string {
  const found = WORLD_REGIONS.find((r) => r.id === regionId);
  return found ? found.label : 'Global (Todas)';
}

export function formatCountdownMMSS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export type TrFn = (pt: string, en: string, es?: string, fr?: string) => string;

export function getLocalizedPackage(pkg: AccessPackageConfig, tr: TrFn): {
  shortName: string;
  priceLabel: string;
  durationLabel: string;
  description: string;
} {
  switch (pkg.id) {
    case 'pacote_01_gratuito':
      return {
        shortName: tr('Pacote 01 • Gratuito', 'Plan 01 • Free', 'Plan 01 • Gratis', 'Forfait 01 • Gratuit'),
        priceLabel: tr('Gratuito', 'Free', 'Gratis', 'Gratuit'),
        durationLabel: tr('1 min por interação', '1 min per session', '1 min por sesión', '1 min par session'),
        description: tr(
          pkg.description,
          'Limits interactions to 1 minute and automatically ends the connection.',
          'Limita las interacciones a 1 minuto y finaliza la conexión automáticamente.',
          'Limite les interactions à 1 minute et coupe la connexion automatiquement.'
        ),
      };
    case 'pacote_02_boas_vindas':
      return {
        shortName: tr('Pacote 02 • Boas Vindas', 'Plan 02 • Welcome', 'Plan 02 • Bienvenida', 'Forfait 02 • Bienvenue'),
        priceLabel: tr('R$ 29,90 no Pix', 'R$ 29,90 via Pix', 'R$ 29,90 vía Pix', 'R$ 29,90 via Pix'),
        durationLabel: tr('15 min por interação', '15 min per session', '15 min por sesión', '15 min par session'),
        description: tr(
          pkg.description,
          'R$ 29,90 via Pix. Global matching without region or gender filters.',
          'R$ 29,90 vía Pix. Sin filtro de región o género en la ruleta.',
          'R$ 29,90 via Pix. Sans choix de région ni de genre dans la roulette.'
        ),
      };
    case 'pacote_03_premium':
      return {
        shortName: tr('Pacote 03 • Região & Gênero', 'Plan 03 • Region & Gender', 'Plan 03 • Región y Género', 'Forfait 03 • Région & Genre'),
        priceLabel: tr('R$ 39,90 / mês', 'R$ 39,90 / mo', 'R$ 39,90 / mes', 'R$ 39,90 / mois'),
        durationLabel: tr('30 min por interação', '30 min per session', '30 min por sesión', '30 min par session'),
        description: tr(
          pkg.description,
          'R$ 39,90/month. Choose world map region, filter by gender, and up to 30 min sessions.',
          'R$ 39,90/mes. Elige región en el planisferio, filtra por género y hasta 30 min por sesión.',
          'R$ 39,90/mois. Choisissez la région sur le planisphère, filtrez par genre et jusqu’à 30 min.'
        ),
      };
    case 'pacote_04_professor':
      return {
        shortName: tr('Pacote 04 • Profissional Aulas', 'Plan 04 • Pro Classes', 'Plan 04 • Profesional Clases', 'Forfait 04 • Pro Cours'),
        priceLabel: tr('R$ 59,90 / mês', 'R$ 59,90 / mo', 'R$ 59,90 / mes', 'R$ 59,90 / mois'),
        durationLabel: tr('60 min por aula', '60 min per class', '60 min por clase', '60 min par cours'),
        description: tr(
          pkg.description,
          'R$ 59,90/month. 60-min classes, region/gender filters, on-video Pix QR Code, bank details, and class calendar.',
          'R$ 59,90/mes. Clases de 60 min, filtros de región/género, QR Pix en video, datos bancarios y agenda.',
          'R$ 59,90/mois. Cours de 60 min, filtres région/genre, QR Pix sur vidéo, coordonnées bancaires et agenda.'
        ),
      };
  }
}

export function getLocalizedRegionLabel(regionId: string | null | undefined, tr: TrFn, short = false): string {
  switch (regionId) {
    case 'america_norte':
      return short
        ? tr('Am. Norte', 'N. America', 'Am. Norte', 'Am. Nord')
        : tr('América do Norte', 'North America', 'América del Norte', 'Amérique du Nord');
    case 'america_sul':
      return short
        ? tr('Am. Sul', 'S. America', 'Am. Sur', 'Am. Sud')
        : tr('América do Sul', 'South America', 'América del Sur', 'Amérique du Sud');
    case 'europa':
      return tr('Europa', 'Europe', 'Europa', 'Europe');
    case 'africa':
      return tr('África', 'Africa', 'África', 'Afrique');
    case 'asia':
      return tr('Ásia', 'Asia', 'Asia', 'Asie');
    case 'oceania':
      return tr('Oceania', 'Oceania', 'Oceanía', 'Océanie');
    default:
      return tr('Global (Todas)', 'Global (All)', 'Global (Todas)', 'Mondial (Toutes)');
  }
}

export function getLocalizedTeachSubject(subj: TeachSubject, tr: TrFn): string {
  switch (subj) {
    case 'idiomas':
      return tr('Idiomas', 'Languages', 'Idiomas', 'Langues');
    case 'musica':
      return tr('Música', 'Music', 'Música', 'Musique');
    default:
      return tr('Outros', 'Others', 'Otros', 'Autres');
  }
}
