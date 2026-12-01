import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { useLanguage, APP_LANGUAGES } from '../context/LanguageContext.tsx';
import { resolveAvatarUrl } from '../services/avatar.ts';
import {
  Video,
  Phone,
  Headphones,
  Copy,
  Check,
  LogIn,
  LogOut,
  ChevronDown,
  Sparkles,
  Radio,
  Sun,
  Moon,
  CalendarClock,
  Globe,
} from 'lucide-react';

interface NavbarProps {
  currentTab: 'roulette' | 'direct' | 'widget' | 'admin';
  onSelectTab: (tab: 'roulette' | 'direct' | 'widget' | 'admin') => void;
  onOpenAuth: () => void;
  onOpenMyAgenda?: () => void;
  pendingReportsCount?: number;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentTab,
  onSelectTab,
  onOpenAuth,
  onOpenMyAgenda,
  pendingReportsCount = 0,
  theme = 'dark',
  onToggleTheme,
}) => {
  const { user, logout, serverMode } = useAuth();
  const { language, languageInfo, setLanguage, tr } = useLanguage();
  const [copied, setCopied] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [langSearch, setLangSearch] = useState('');
  const langMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!langMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [langMenuOpen]);

  const filteredLanguages = langSearch.trim()
    ? APP_LANGUAGES.filter((opt) => {
        const q = langSearch.trim().toLowerCase();
        return (
          opt.label.toLowerCase().includes(q) ||
          opt.englishName.toLowerCase().includes(q) ||
          opt.shortLabel.toLowerCase().includes(q) ||
          opt.code.toLowerCase().includes(q)
        );
      })
    : APP_LANGUAGES;

  const reservedAgendaCount =
    user?.agenda_slots?.filter((s) => s.status === 'reserved').length || 0;

  const copyCode = () => {
    if (user?.unique_code) {
      navigator.clipboard.writeText(user.unique_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-zinc-950/80 backdrop-blur-md border-b border-zinc-800/80 px-2.5 sm:px-4 lg:px-8 py-2 sm:py-3">
      <div className="max-w-7xl mx-auto flex flex-wrap md:flex-nowrap items-center justify-between gap-2 md:gap-4">
        {/* Brand Logo */}
        <div className="order-1 flex items-center gap-1.5 sm:gap-3 min-w-0">
          <div className="relative flex items-center justify-center w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 shadow-lg shadow-indigo-600/30 shrink-0">
            <Radio className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
            <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
            </span>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-sm sm:text-lg text-white tracking-tight truncate">
                Chat<span className="text-indigo-400">P2P</span>
              </span>
              <span
                className={`hidden sm:inline-block text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border whitespace-nowrap ${
                  serverMode === 'connected'
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                    : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                }`}
                title={
                  serverMode === 'connected'
                    ? tr('Conectado ao servidor Socket.io em tempo real', 'Connected to real-time Socket.io server', 'Conectado al servidor Socket.io en tiempo real', 'Connecté au serveur Socket.io en temps réel')
                    : tr('Executando em modo resiliente local / Vercel', 'Running in resilient local / P2P mode', 'Ejecutando en modo resiliente local / P2P', 'Exécution en mode résilient local / P2P')
                }
              >
                {serverMode === 'connected'
                  ? tr('● Servidor Online', '● Server Online', '● Servidor En Línea', '● Serveur En Ligne')
                  : tr('⚡ Modo Resiliente P2P', '⚡ Resilient P2P Mode', '⚡ Modo Resiliente P2P', '⚡ Mode Résilient P2P')}
              </span>
            </div>
            <p className="text-[11px] text-zinc-400 hidden sm:block">
              {tr(
                'Vídeo aleatório & chamadas diretas por código',
                'Random video & direct code calls',
                'Video aleatorio y llamadas directas por código',
                'Vidéo aléatoire & appels directs par code'
              )}
            </p>
          </div>
        </div>

        {/* Navigation Tabs (Full-width organized second row on mobile, centered on desktop) */}
        <nav className="order-3 md:order-2 w-full md:w-auto grid grid-cols-3 md:flex items-center gap-1 sm:gap-1.5 bg-zinc-900/90 border border-zinc-800 p-1 rounded-xl">
          <button
            onClick={() => onSelectTab('roulette')}
            className={`flex items-center justify-center gap-1 sm:gap-2 px-1 sm:px-3.5 py-1.5 rounded-lg text-[10.5px] sm:text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
              currentTab === 'roulette'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
                : 'text-zinc-400 hover:text-white hover:bg-zinc-800'
            }`}
          >
            <Video className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="truncate">{tr('Roleta Global', 'Global Roulette', 'Ruleta Global', 'Roulette Mondiale')}</span>
          </button>

          <button
            onClick={() => onSelectTab('direct')}
            className={`flex items-center justify-center gap-1 sm:gap-2 px-1 sm:px-3.5 py-1.5 rounded-lg text-[10.5px] sm:text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
              currentTab === 'direct'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
                : 'text-zinc-400 hover:text-white hover:bg-zinc-800'
            }`}
          >
            <Phone className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="truncate">{tr('Chamada Direta', 'Direct Call', 'Llamada Directa', 'Appel Direct')}</span>
          </button>

          <button
            onClick={() => onSelectTab('widget')}
            className={`flex items-center justify-center gap-1 sm:gap-2 px-1 sm:px-3.5 py-1.5 rounded-lg text-[10.5px] sm:text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
              currentTab === 'widget'
                ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/25'
                : 'text-zinc-400 hover:text-white hover:bg-zinc-800'
            }`}
          >
            <Headphones className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="truncate">{tr('Atendimento Web', 'Web Support', 'Atención Web', 'Support Web')}</span>
          </button>
        </nav>

        {/* User Status / Actions */}
        <div className="order-2 md:order-3 flex items-center gap-1 sm:gap-2.5 shrink-0">
          {/* Multi-Language Selector in Head */}
          <div className="relative" ref={langMenuRef}>
            <button
              type="button"
              onClick={() => {
                setLangMenuOpen((prev) => !prev);
                setLangSearch('');
                setMenuOpen(false);
              }}
              className="flex items-center gap-1 px-2 py-1.5 sm:px-2.5 sm:py-2 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-indigo-500/50 rounded-xl text-xs font-semibold text-zinc-200 hover:text-white transition cursor-pointer shrink-0"
              title={tr('Selecionar idioma', 'Select language', 'Seleccionar idioma', 'Choisir la langue')}
              aria-label={tr('Selecionar idioma', 'Select language', 'Seleccionar idioma', 'Choisir la langue')}
            >
              <Globe className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <span className="text-[11px] font-bold">{languageInfo.flag} {languageInfo.shortLabel}</span>
              <ChevronDown className="w-3 h-3 text-zinc-400 shrink-0" />
            </button>

            {langMenuOpen && (
              <div className="absolute right-0 mt-2 w-56 bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden z-50 text-xs">
                <div className="p-2 border-b border-zinc-800">
                  <input
                    type="text"
                    value={langSearch}
                    onChange={(e) => setLangSearch(e.target.value)}
                    placeholder={tr('Selecionar idioma', 'Select language', 'Seleccionar idioma', 'Choisir la langue')}
                    autoFocus
                    className="w-full px-2.5 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-[11px] text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="max-h-72 overflow-y-auto py-1">
                  {filteredLanguages.map((opt) => {
                    const active = opt.code === language;
                    return (
                      <button
                        key={opt.code}
                        type="button"
                        onClick={() => {
                          setLanguage(opt.code);
                          setLangMenuOpen(false);
                          setLangSearch('');
                        }}
                        className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 transition cursor-pointer ${
                          active
                            ? 'bg-indigo-600/20 text-indigo-300 font-bold'
                            : 'text-zinc-300 hover:text-white hover:bg-zinc-800'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="shrink-0">{opt.flag}</span>
                          <span className="truncate">{opt.label}</span>
                          <span className="text-[10px] text-zinc-500 shrink-0">({opt.shortLabel})</span>
                        </span>
                        {active && <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0" />}
                      </button>
                    );
                  })}
                  {filteredLanguages.length === 0 && (
                    <div className="px-3 py-3 text-center text-[11px] text-zinc-500">
                      —
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              className="flex items-center gap-1.5 p-1.5 sm:px-2.5 sm:py-2 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-xl text-xs font-semibold text-zinc-300 hover:text-white transition cursor-pointer shrink-0"
              title={
                theme === 'light'
                  ? tr('Alternar para tema escuro padrão', 'Switch to default dark theme', 'Cambiar al tema oscuro', 'Passer au thème sombre')
                  : tr('Alternar para tema CSS com cores mais claras', 'Switch to light theme', 'Cambiar al tema claro', 'Passer au thème clair')
              }
              aria-label={
                theme === 'light'
                  ? tr('Alternar para tema escuro padrão', 'Switch to default dark theme', 'Cambiar al tema oscuro', 'Passer au thème sombre')
                  : tr('Alternar para tema CSS com cores mais claras', 'Switch to light theme', 'Cambiar al tema claro', 'Passer au thème clair')
              }
            >
              {theme === 'light' ? (
                <>
                  <Moon className="w-3.5 h-3.5 text-indigo-400" />
                  <span className="hidden lg:inline">{tr('Escuro', 'Dark', 'Oscuro', 'Sombre')}</span>
                </>
              ) : (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden lg:inline">{tr('Claro', 'Light', 'Claro', 'Clair')}</span>
                </>
              )}
            </button>
          )}
          {user ? (
            <div className="flex items-center gap-1 sm:gap-3">
              {/* Unique Code Badge with 1-Click Copy */}
              <button
                onClick={copyCode}
                className="group relative flex items-center gap-1 sm:gap-2 px-2 sm:px-3 py-1 sm:py-1.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 hover:border-indigo-500/60 rounded-xl transition cursor-pointer"
                title={tr('Seu Código de Chamada', 'Your Call Code', 'Tu Código de Llamada', 'Votre Code d’Appel')}
              >
                <div className="text-left">
                  <div className="hidden sm:block text-[10px] uppercase font-bold text-zinc-400 group-hover:text-indigo-300 transition">
                    {tr('Seu Código de Chamada', 'Your Call Code', 'Tu Código de Llamada', 'Votre Code d’Appel')}
                  </div>
                  <div className="font-mono text-[10.5px] sm:text-xs font-bold text-emerald-400 tracking-wider">
                    {user.unique_code}
                  </div>
                </div>
                {copied ? (
                  <Check className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <Copy className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-zinc-400 group-hover:text-white shrink-0" />
                )}

                {copied && (
                  <div className="absolute -bottom-8 left-1/2 -translate-x-1/2 bg-zinc-900 border border-emerald-500/40 text-emerald-300 text-[10px] px-2 py-0.5 rounded shadow-lg whitespace-nowrap z-50">
                    {tr('Copiado para o clipboard!', 'Copied to clipboard!', '¡Copiado al portapapeles!', 'Copié dans le presse-papiers !')}
                  </div>
                )}
              </button>

              {/* User Avatar & Menu */}
              <div className="relative">
                <button
                  onClick={() => {
                    setMenuOpen(!menuOpen);
                    setLangMenuOpen(false);
                  }}
                  className="flex items-center gap-1 sm:gap-2 p-1 sm:p-1.5 sm:pr-2.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-xl transition"
                >
                  <img
                    src={resolveAvatarUrl(user.avatar, user.username)}
                    alt={user.username}
                    className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg object-cover border border-zinc-700"
                  />
                  <div className="text-left hidden md:block">
                    <span className="block text-xs font-semibold text-white truncate max-w-[100px]">
                      {user.username}
                    </span>
                    <span className="block text-[10px] text-zinc-400">
                      {user.role === 'admin'
                        ? tr('🛡️ Admin', '🛡️ Admin', '🛡️ Admin', '🛡️ Admin')
                        : tr('👤 Usuário', '👤 User', '👤 Usuario', '👤 Utilisateur')}
                    </span>
                  </div>
                  <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
                </button>

                {menuOpen && (
                  <div
                    className="absolute right-0 mt-2 w-56 bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl py-2 z-50 text-xs"
                    onClick={() => setMenuOpen(false)}
                  >
                    <div className="px-4 py-2 border-b border-zinc-800">
                      <p className="font-semibold text-white">{user.username}</p>
                      <p className="text-zinc-400 text-[11px] truncate">{user.email}</p>
                      <p className="font-mono text-emerald-400 text-[11px] mt-1 font-bold">
                        {user.unique_code}
                      </p>
                    </div>

                    {(user.access_package === 'pacote_04_professor' || user.role === 'admin') &&
                      onOpenMyAgenda && (
                        <button
                          onClick={onOpenMyAgenda}
                          className="w-full text-left px-4 py-2 text-emerald-300 hover:text-white hover:bg-zinc-800 flex items-center justify-between gap-2"
                        >
                          <span className="flex items-center gap-2">
                            <CalendarClock className="w-3.5 h-3.5 text-emerald-400" />
                            {tr('Minha Agenda (Plano 4)', 'My Schedule (Plan 4)', 'Mi Agenda (Plan 4)', 'Mon Agenda (Forfait 4)')}
                          </span>
                          {reservedAgendaCount > 0 && (
                            <span className="px-1.5 py-0.5 bg-amber-500/20 text-amber-300 border border-amber-500/40 rounded font-mono text-[10px] font-bold">
                              {reservedAgendaCount}
                            </span>
                          )}
                        </button>
                      )}

                    <button
                      onClick={onOpenAuth}
                      className="w-full text-left px-4 py-2 text-zinc-300 hover:text-white hover:bg-zinc-800 flex items-center gap-2"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                      {tr('Trocar de Conta / Demo', 'Switch Account / Demo', 'Cambiar Cuenta / Demo', 'Changer de Compte / Démo')}
                    </button>

                    <button
                      onClick={logout}
                      className="w-full text-left px-4 py-2 text-red-400 hover:text-red-300 hover:bg-red-500/10 flex items-center gap-2 border-t border-zinc-800 mt-1"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      {tr('Sair da Conta', 'Sign Out', 'Cerrar Sesión', 'Se Déconnecter')}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <button
              onClick={onOpenAuth}
              className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold shadow-md shadow-indigo-600/20 transition whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span>{tr('Entrar', 'Sign In', 'Entrar', 'Connexion')}</span>
              <span className="hidden sm:inline">{tr('/ Cadastrar', '/ Sign Up', '/ Registrarse', '/ S’inscrire')}</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
