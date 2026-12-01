import React, { useState } from 'react';
import { ShieldAlert, CheckSquare, Square, Ban, Scale, UserCheck, AlertTriangle } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext.tsx';

interface TermsModalProps {
  isOpen: boolean;
  onAccept: () => void;
}

export const TermsModal: React.FC<TermsModalProps> = ({ isOpen, onAccept }) => {
  const { tr } = useLanguage();
  const [confirmedAge, setConfirmedAge] = useState(false);
  const [confirmedConduct, setConfirmedConduct] = useState(false);
  const [confirmedModeration, setConfirmedModeration] = useState(false);
  const [declinedNotice, setDeclinedNotice] = useState(false);

  if (!isOpen) return null;

  const canEnter = confirmedAge && confirmedConduct && confirmedModeration;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/95 backdrop-blur-lg overflow-y-auto">
      <div className="relative w-full max-w-xl bg-zinc-900 border-2 border-indigo-500/40 rounded-3xl p-6 sm:p-8 shadow-2xl my-auto">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-12 h-12 rounded-2xl bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400 shrink-0">
            <Scale className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-widest text-indigo-400">
              {tr(
                'Termo Obrigatório de Aceite e Conduta',
                'Mandatory Terms & Conduct Agreement',
                'Término Obligatorio de Aceptación y Conducta',
                'Conditions Générales et Charte Obligatoires'
              )}
            </span>
            <h2 className="text-xl font-black text-white">
              {tr(
                'Regras da Plataforma Chat P2P',
                'Chat P2P Platform Rules',
                'Reglas de la Plataforma Chat P2P',
                'Règles de la Plateforme Chat P2P'
              )}
            </h2>
          </div>
        </div>

        <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 space-y-3 text-xs text-zinc-300 leading-relaxed mb-5 max-h-64 overflow-y-auto">
          <p className="font-semibold text-white">
            {tr(
              'Antes de acessar as transmissões de áudio e vídeo, leia e confirme todas as exigências abaixo:',
              'Before accessing audio and video streams, please read and confirm all requirements below:',
              'Antes de acceder a las transmisiones de audio y video, lea y confirme todos los requisitos a continuación:',
              'Avant d’accéder aux flux audio et vidéo, veuillez lire et confirmer toutes les exigences ci-dessous :'
            )}
          </p>

          <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-zinc-900/80 border border-zinc-800">
            <UserCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <p>
              <strong className="text-white">
                {tr('1. Maioridade Obrigatória (+18):', '1. Legal Age Required (18+):', '1. Mayoría de Edad Obligatoria (+18):', '1. Majorité Obligatoire (+18) :')}
              </strong>{' '}
              {tr(
                'Declaro ser maior de idade (18 anos ou mais) e possuir plena capacidade civil para utilizar esta ferramenta de comunicação em tempo real.',
                'I declare that I am of legal age (18 years or older) and have full legal capacity to use this real-time communication tool.',
                'Declaro ser mayor de edad (18 años o más) y tener plena capacidad legal para usar esta herramienta de comunicación en tiempo real.',
                'Je déclare être majeur (18 ans ou plus) et avoir la pleine capacité juridique pour utiliser cet outil de communication en temps réel.'
              )}
            </p>
          </div>

          <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-zinc-900/80 border border-zinc-800">
            <ShieldAlert className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
            <p>
              <strong className="text-white">
                {tr('2. Respeito e Zero Discriminação:', '2. Respect & Zero Discrimination:', '2. Respeto y Cero Discriminación:', '2. Respect et Zéro Discrimination :')}
              </strong>{' '}
              {tr(
                'Comprometo-me a agir com cordialidade, conduta ética e respeito mútuo, jamais praticando qualquer tipo de discriminação (racial, étnica, religiosa, de gênero, orientação ou origem) nem discurso de ódio.',
                'I agree to act with courtesy, ethical conduct, and mutual respect, never engaging in any discrimination (racial, ethnic, religious, gender, orientation, or origin) or hate speech.',
                'Me comprometo a actuar con cordialidad, ética y respeto mutuo, sin practicar discriminación ni discursos de odio de ningún tipo.',
                'Je m’engage à agir avec courtoisie, éthique et respect mutuel, sans jamais pratiquer de discrimination ni de discours de haine.'
              )}
            </p>
          </div>

          <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-red-950/30 border border-red-500/30">
            <Ban className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <p>
              <strong className="text-red-300">
                {tr('3. Proibição de Conteúdo Sexual ou Erótico:', '3. Prohibition of Sexual or Erotic Content:', '3. Prohibición de Contenido Sexual o Erótico:', '3. Interdiction de Contenu Sexuel ou Érotique :')}
              </strong>{' '}
              {tr(
                'É terminantemente proibido utilizar esta plataforma para exibição de nudez, atos ou insinuações de cunho sexual ou erótico, assédio ou qualquer conteúdo impróprio.',
                'It is strictly forbidden to use this platform to display nudity, sexual or erotic acts/innuendo, harassment, or any inappropriate content.',
                'Está terminantemente prohibido usar esta plataforma para mostrar desnudez, actos sexuales o eróticos, acoso o contenido inapropiado.',
                'Il est strictement interdit d’utiliser cette plateforme pour afficher de la nudité, des actes sexuels ou érotiques, du harcèlement ou tout contenu inapproprié.'
              )}
            </p>
          </div>

          <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-amber-950/30 border border-amber-500/30">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <p>
              <strong className="text-amber-200">
                {tr('4. Denúncias, Monitoramento e Banimento:', '4. Reports, Moderation & Banning:', '4. Denuncias, Moderación y Baneo:', '4. Signalements, Modération et Bannissement :')}
              </strong>{' '}
              {tr(
                'Estou ciente de que todas as transmissões estão sujeitas à moderação de segurança da administração e que, ao ser denunciado ou violar qualquer regra, minha conta e acesso poderão ser banidos imediatamente.',
                'I acknowledge that all streams are subject to safety moderation and that if reported or violating any rule, my account and access may be banned immediately.',
                'Soy consciente de que las transmisiones están sujetas a moderación y que al ser denunciado o infringir una regla, mi cuenta podrá ser baneada de inmediato.',
                'Je suis conscient que les flux sont soumis à modération et qu’en cas de signalement ou d’infraction, mon compte pourra être banni immédiatement.'
              )}
            </p>
          </div>
        </div>

        {/* Interactive Acceptance Checkboxes */}
        <div className="space-y-2.5 mb-6 text-xs">
          <button
            type="button"
            onClick={() => {
              setConfirmedAge((v) => !v);
              setDeclinedNotice(false);
            }}
            className={`w-full flex items-center gap-3 p-3 rounded-xl border text-left transition cursor-pointer ${
              confirmedAge
                ? 'bg-emerald-950/30 border-emerald-500/50 text-white'
                : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
            }`}
          >
            {confirmedAge ? (
              <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <Square className="w-4 h-4 text-zinc-500 shrink-0" />
            )}
            <span>
              {tr(
                'Confirmo que sou maior de idade (18 anos ou mais).',
                'I confirm that I am of legal age (18 years or older).',
                'Confirmo que soy mayor de edad (18 años o más).',
                'Je confirme que je suis majeur (18 ans ou plus).'
              )}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setConfirmedConduct((v) => !v);
              setDeclinedNotice(false);
            }}
            className={`w-full flex items-center gap-3 p-3 rounded-xl border text-left transition cursor-pointer ${
              confirmedConduct
                ? 'bg-emerald-950/30 border-emerald-500/50 text-white'
                : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
            }`}
          >
            {confirmedConduct ? (
              <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <Square className="w-4 h-4 text-zinc-500 shrink-0" />
            )}
            <span>
              {tr(
                'Comprometo-me a manter conduta e respeito, sem discriminação, discurso de ódio ou qualquer uso sexual/erótico.',
                'I agree to maintain respectful conduct, with no discrimination, hate speech, or sexual/erotic use.',
                'Me comprometo a mantener una conducta respetuosa, sin discriminación, odio ni uso sexual o erótico.',
                'Je m’engage à respecter la charte de conduite, sans discrimination, haine ni contenu sexuel ou érotique.'
              )}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setConfirmedModeration((v) => !v);
              setDeclinedNotice(false);
            }}
            className={`w-full flex items-center gap-3 p-3 rounded-xl border text-left transition cursor-pointer ${
              confirmedModeration
                ? 'bg-emerald-950/30 border-emerald-500/50 text-white'
                : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
            }`}
          >
            {confirmedModeration ? (
              <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <Square className="w-4 h-4 text-zinc-500 shrink-0" />
            )}
            <span>
              {tr(
                'Estou ciente de que ao ser denunciado poderei ser banido pela administração.',
                'I understand that if reported, I may be banned by platform moderation.',
                'Sé que al ser denunciado puedo ser baneado por la administración.',
                'Je comprends qu’en cas de signalement, je peux être banni par la modération.'
              )}
            </span>
          </button>
        </div>

        {declinedNotice && (
          <div className="mb-4 p-3 bg-red-950/50 border border-red-500/40 rounded-xl text-xs text-red-200 text-center">
            {tr(
              'O aceite integral dos termos e a confirmação de maioridade são obrigatórios para acessar a plataforma.',
              'Full acceptance of the terms and legal age confirmation are required to access the platform.',
              'La aceptación total de los términos y la confirmación de mayoría de edad son obligatorias para ingresar.',
              'L’acceptation complète des conditions et la confirmation de majorité sont obligatoires pour accéder.'
            )}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={() => setDeclinedNotice(true)}
            className="sm:w-1/3 py-3 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-semibold rounded-xl text-xs transition cursor-pointer"
          >
            {tr('Não Concordo', 'I Disagree', 'No Acepto', 'Je Refuse')}
          </button>
          <button
            type="button"
            disabled={!canEnter}
            onClick={onAccept}
            className="sm:w-2/3 py-3 bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-white font-bold rounded-xl text-xs sm:text-sm transition shadow-lg shadow-emerald-600/20 disabled:shadow-none cursor-pointer disabled:cursor-not-allowed"
          >
            {tr(
              'Aceitar Termos e Acessar Plataforma',
              'Accept Terms & Enter Platform',
              'Aceptar Términos y Acceder',
              'Accepter et Accéder'
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
