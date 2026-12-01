import React, { useState } from 'react';
import { X, AlertTriangle, ShieldCheck, Flag } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useLanguage } from '../context/LanguageContext.tsx';

interface ReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  reportedCode?: string;
  reportedName?: string;
}

export const ReportModal: React.FC<ReportModalProps> = ({
  isOpen,
  onClose,
  reportedCode = '',
  reportedName = 'Usuário',
}) => {
  const { user } = useAuth();
  const { tr } = useLanguage();
  const [reason, setReason] = useState('Conteúdo impróprio / Nudez');
  const [details, setDetails] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportedCode) return;

    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reporterId: user?.id || 'guest',
          reportedCode,
          reason,
          details,
        }),
      });

      if (res.ok) {
        setSubmitted(true);
        setTimeout(() => {
          setSubmitted(false);
          onClose();
        }, 1800);
      } else {
        const data = await res.json();
        setError(data.error || tr('Erro ao enviar denúncia.', 'Error sending report.', 'Error al enviar reporte.', 'Erreur lors de l’envoi.'));
      }
    } catch {
      setError(tr('Erro de conexão ao enviar denúncia.', 'Connection error sending report.', 'Error de conexión al reportar.', 'Erreur de connexion lors du signalement.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div className="relative w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl p-6">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 transition"
        >
          <X className="w-5 h-5" />
        </button>

        {submitted ? (
          <div className="text-center py-6 space-y-3">
            <div className="w-12 h-12 bg-emerald-500/20 text-emerald-400 rounded-full flex items-center justify-center mx-auto">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-white">
              {tr('Denúncia Enviada', 'Report Submitted', 'Reporte Enviado', 'Signalement Envoyé')}
            </h3>
            <p className="text-sm text-zinc-400">
              {tr(
                'Obrigado por ajudar a manter o ChatP2P seguro. Nossa moderação analisará este usuário imediatamente.',
                'Thank you for helping keep ChatP2P safe. Our moderation team will review this user immediately.',
                'Gracias por ayudar a mantener seguro a ChatP2P. Nuestro equipo revisará a este usuario de inmediato.',
                'Merci de contribuer à la sécurité de ChatP2P. Notre équipe va examiner cet utilisateur immédiatement.'
              )}
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="flex items-center gap-3 pb-2 border-b border-zinc-800">
              <div className="p-2 bg-red-500/10 text-red-400 rounded-lg">
                <Flag className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">
                  {tr('Denunciar Usuário', 'Report User', 'Denunciar Usuario', 'Signaler l’utilisateur')}
                </h3>
                <p className="text-xs text-zinc-400">
                  {reportedName} ({reportedCode})
                </p>
              </div>
            </div>

            {error && (
              <div className="p-3 bg-red-950/40 border border-red-500/30 rounded-xl text-xs text-red-300">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                {tr('Motivo da Denúncia', 'Report Reason', 'Motivo de la Denuncia', 'Motif du Signalement')}
              </label>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-white text-sm focus:outline-none focus:border-red-500"
              >
                <option value="Conteúdo impróprio / Nudez">
                  {tr('Nudez ou conteúdo sexual explícito', 'Nudity or explicit sexual content', 'Desnudez o contenido sexual explícito', 'Nudité ou contenu sexuel explicite')}
                </option>
                <option value="Assédio ou ofensas verbais">
                  {tr('Assédio, discriminação ou ofensas', 'Harassment, discrimination, or abuse', 'Acoso, discriminación u ofensas', 'Harcèlement, discrimination ou insultes')}
                </option>
                <option value="Spam / Golpes / Publicidade">
                  {tr('Spam, links suspeitos ou golpes', 'Spam, suspicious links, or scams', 'Spam, enlaces sospechosos o estafas', 'Spam, liens suspects ou arnaques')}
                </option>
                <option value="Ameaças de violência">
                  {tr('Ameaças ou comportamento perigoso', 'Threats or dangerous behavior', 'Amenazas o comportamiento peligroso', 'Menaces ou comportement dangereux')}
                </option>
                <option value="Outro">
                  {tr('Outro comportamento inadequado', 'Other inappropriate behavior', 'Otro comportamiento inapropiado', 'Autre comportement inapproprié')}
                </option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                {tr('Detalhes adicionais (opcional)', 'Additional details (optional)', 'Detalles adicionales (opcional)', 'Détails supplémentaires (facultatif)')}
              </label>
              <textarea
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                rows={3}
                placeholder={tr(
                  'Descreva o que ocorreu durante a chamada...',
                  'Describe what happened during the call...',
                  'Describe lo que ocurrió durante la llamada...',
                  'Décrivez ce qui s’est passé pendant l’appel...'
                )}
                className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-white text-sm placeholder-zinc-500 focus:outline-none focus:border-red-500"
              />
            </div>

            <div className="p-3 bg-zinc-950/60 border border-zinc-800 rounded-xl text-[11px] text-zinc-400 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                {tr(
                  'Usuários denunciados com confirmação de infração pelo Painel Admin têm o IP e conta permanentemente banidos.',
                  'Users reported with confirmed violations by the Admin Panel have their IP and account permanently banned.',
                  'Los usuarios denunciados con infracción confirmada por el Panel Admin tendrán su IP y cuenta bloqueadas permanentemente.',
                  'Les utilisateurs signalés pour infraction confirmée auront leur IP et leur compte bannis définitivement.'
                )}
              </span>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white rounded-xl text-sm transition"
              >
                {tr('Cancelar', 'Cancel', 'Cancelar', 'Annuler')}
              </button>
              <button
                type="submit"
                disabled={loading}
                className="flex-1 py-2.5 bg-red-600 hover:bg-red-500 active:bg-red-700 text-white font-medium rounded-xl text-sm transition disabled:opacity-50"
              >
                {loading
                  ? tr('Enviando...', 'Submitting...', 'Enviando...', 'Envoi...')
                  : tr('Confirmar Denúncia', 'Submit Report', 'Confirmar Reporte', 'Confirmer le Signalement')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
