import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  ExtraAppLanguage,
  translateExtraLanguage,
} from '../constants/translations/index.ts';

export type AppLanguage = 'pt' | 'en' | 'es' | 'fr' | ExtraAppLanguage;

export interface LanguageOption {
  code: AppLanguage;
  shortLabel: string;
  label: string;
  englishName: string;
  flag: string;
  htmlLang: string;
  locale: string;
}

export const APP_LANGUAGES: LanguageOption[] = [
  { code: 'pt', shortLabel: 'PT', label: 'Português', englishName: 'Portuguese', flag: '🇧🇷', htmlLang: 'pt-BR', locale: 'pt-BR' },
  { code: 'en', shortLabel: 'EN', label: 'English', englishName: 'English', flag: '🇺🇸', htmlLang: 'en', locale: 'en-US' },
  { code: 'es', shortLabel: 'ES', label: 'Español', englishName: 'Spanish', flag: '🇪🇸', htmlLang: 'es', locale: 'es-ES' },
  { code: 'fr', shortLabel: 'FR', label: 'Français', englishName: 'French', flag: '🇫🇷', htmlLang: 'fr', locale: 'fr-FR' },
  { code: 'de', shortLabel: 'DE', label: 'Deutsch', englishName: 'German', flag: '🇩🇪', htmlLang: 'de', locale: 'de-DE' },
  { code: 'it', shortLabel: 'IT', label: 'Italiano', englishName: 'Italian', flag: '🇮🇹', htmlLang: 'it', locale: 'it-IT' },
  { code: 'nl', shortLabel: 'NL', label: 'Nederlands', englishName: 'Dutch', flag: '🇳🇱', htmlLang: 'nl', locale: 'nl-NL' },
  { code: 'sv', shortLabel: 'SV', label: 'Svenska', englishName: 'Swedish', flag: '🇸🇪', htmlLang: 'sv', locale: 'sv-SE' },
  { code: 'fi', shortLabel: 'FI', label: 'Suomi', englishName: 'Finnish', flag: '🇫🇮', htmlLang: 'fi', locale: 'fi-FI' },
  { code: 'no', shortLabel: 'NO', label: 'Norsk', englishName: 'Norwegian', flag: '🇳🇴', htmlLang: 'nb', locale: 'nb-NO' },
  { code: 'da', shortLabel: 'DA', label: 'Dansk', englishName: 'Danish', flag: '🇩🇰', htmlLang: 'da', locale: 'da-DK' },
  { code: 'pl', shortLabel: 'PL', label: 'Polski', englishName: 'Polish', flag: '🇵🇱', htmlLang: 'pl', locale: 'pl-PL' },
  { code: 'ru', shortLabel: 'RU', label: 'Русский', englishName: 'Russian', flag: '🇷🇺', htmlLang: 'ru', locale: 'ru-RU' },
  { code: 'tr', shortLabel: 'TR', label: 'Türkçe', englishName: 'Turkish', flag: '🇹🇷', htmlLang: 'tr', locale: 'tr-TR' },
  { code: 'ja', shortLabel: 'JA', label: '日本語', englishName: 'Japanese', flag: '🇯🇵', htmlLang: 'ja', locale: 'ja-JP' },
  { code: 'ko', shortLabel: 'KO', label: '한국어', englishName: 'Korean', flag: '🇰🇷', htmlLang: 'ko', locale: 'ko-KR' },
  { code: 'zh', shortLabel: 'ZH', label: '简体中文', englishName: 'Chinese Simplified', flag: '🇨🇳', htmlLang: 'zh-CN', locale: 'zh-CN' },
  { code: 'zh-TW', shortLabel: '繁中', label: '繁體中文', englishName: 'Chinese Traditional', flag: '🇹🇼', htmlLang: 'zh-TW', locale: 'zh-TW' },
  { code: 'ar', shortLabel: 'AR', label: 'العربية', englishName: 'Arabic', flag: '🇸🇦', htmlLang: 'ar', locale: 'ar-SA' },
  { code: 'hi', shortLabel: 'HI', label: 'हिन्दी', englishName: 'Hindi', flag: '🇮🇳', htmlLang: 'hi', locale: 'hi-IN' },
];

const VALID_LANGUAGES = new Set<string>(APP_LANGUAGES.map((l) => l.code));
const LANGUAGE_STORAGE_KEY = 'cr_app_language';

const SEO_METADATA: Record<AppLanguage, { title: string; description: string }> = {
  pt: {
    title: 'ChatP2P – Vídeo Aleatório Global & Chamadas Diretas | RCS',
    description:
      'ChatP2P por RCS: plataforma em tempo real com Roleta Global P2P, chamadas diretas por código exclusivo, agenda de aulas e atendimento web.',
  },
  en: {
    title: 'ChatP2P – Global Random Video & Direct Calls | RCS',
    description:
      'ChatP2P by RCS: real-time P2P video roulette, direct code calls, class scheduling calendar, and live web support.',
  },
  es: {
    title: 'ChatP2P – Video Aleatorio Global y Llamadas Directas | RCS',
    description:
      'ChatP2P por RCS: plataforma en tiempo real con Ruleta Global P2P, llamadas directas por código único, agenda de clases y atención web.',
  },
  fr: {
    title: 'ChatP2P – Vidéo Aléatoire Mondiale & Appels Directs | RCS',
    description:
      'ChatP2P par RCS : plateforme en temps réel avec Roulette Mondiale P2P, appels directs par code unique, agenda de cours et support web.',
  },
  de: {
    title: 'ChatP2P – Globales Zufallsvideo & Direktanrufe | RCS',
    description:
      'ChatP2P von RCS: Echtzeit-P2P-Videoroulette, Direktanrufe per Code, Kurskalender und Live-Web-Support.',
  },
  it: {
    title: 'ChatP2P – Video Casuali Globali e Chiamate Dirette | RCS',
    description:
      'ChatP2P di RCS: roulette video P2P in tempo reale, chiamate dirette con codice univoco, calendario lezioni e supporto web.',
  },
  nl: {
    title: 'ChatP2P – Wereldwijde Willekeurige Video & Direct Bellen | RCS',
    description:
      'ChatP2P door RCS: realtime P2P-videoroulette, direct bellen met unieke code, lesagenda en live websupport.',
  },
  sv: {
    title: 'ChatP2P – Global Slumpvideo & Direktsamtal | RCS',
    description:
      'ChatP2P av RCS: P2P-videoroulette i realtid, direktsamtal via kod, lektionsschema och webbsupport.',
  },
  fi: {
    title: 'ChatP2P – Globaali Satunnainen Video & Suorat Puhelut | RCS',
    description:
      'ChatP2P (tekijä RCS): reaaliaikainen P2P-videoruletti, suorat koodipuhelut, opetuskalenteri ja verkkotuki.',
  },
  no: {
    title: 'ChatP2P – Global Tilfeldig Video & Direkte Anrop | RCS',
    description:
      'ChatP2P av RCS: sanntids P2P-videorulett, direkte kodeanrop, timekalender og direkte nettsupport.',
  },
  da: {
    title: 'ChatP2P – Global Tilfældig Video & Direkte Opkald | RCS',
    description:
      'ChatP2P af RCS: P2P-videoroulette i realtid, direkte kodeopkald, undervisningskalender og live websupport.',
  },
  pl: {
    title: 'ChatP2P – Globalna Ruletka Wideo i Połączenia Bezpośrednie | RCS',
    description:
      'ChatP2P autorstwa RCS: ruletka wideo P2P w czasie rzeczywistym, rozmowy po unikalnym kodzie, grafik zajęć i wsparcie web.',
  },
  ru: {
    title: 'ChatP2P – Глобальное видео и прямые звонки | RCS',
    description:
      'ChatP2P от RCS: P2P видео-рулетка в реальном времени, прямые звонки по уникальному коду, календарь занятий и веб-поддержка.',
  },
  tr: {
    title: 'ChatP2P – Küresel Rastgele Video ve Doğrudan Aramalar | RCS',
    description:
      'RCS tarafından ChatP2P: gerçek zamanlı P2P video ruleti, özel kodla doğrudan arama, ders takvimi ve canlı web desteği.',
  },
  ja: {
    title: 'ChatP2P – グローバルランダムビデオ＆ダイレクト通話 | RCS',
    description:
      'RCS開発 ChatP2P：リアルタイムP2Pビデオルレット、固有コードによる直接通話、レッスン予定カレンダー、Webサポート。',
  },
  ko: {
    title: 'ChatP2P – 글로벌 랜덤 비디오 & 직접 통화 | RCS',
    description:
      'RCS 제작 ChatP2P: 실시간 P2P 비디오 룰렛, 고유 코드 직접 통화, 수업 일정 캘린더 및 실시간 웹 고객지원 플랫폼.',
  },
  zh: {
    title: 'ChatP2P – 全球随机视频与直接通话 | RCS',
    description:
      'RCS 出品 ChatP2P：实时 P2P 视频轮盘、专属代码直接通话、课程预约日历与实时网页客服平台。',
  },
  'zh-TW': {
    title: 'ChatP2P – 全球隨機視訊與直接通話 | RCS',
    description:
      'RCS 開發 ChatP2P：即時 P2P 視訊輪盤、專屬代碼直接通話、課程預約行事曆與即時網頁客服平台。',
  },
  ar: {
    title: 'ChatP2P – فيديو عشوائي عالمي ومكالمات مباشرة | RCS',
    description:
      'ChatP2P من تطوير RCS: روليت فيديو P2P فوري، مكالمات مباشرة برمز فريد، تقويم دروس ودعم مباشر عبر الويب.',
  },
  hi: {
    title: 'ChatP2P – ग्लोबल रैंडम वीडियो और डायरेक्ट कॉल | RCS',
    description:
      'RCS द्वारा ChatP2P: रीयल-टाइम P2P वीडियो रूलेट, विशिष्ट कोड द्वारा सीधी कॉल, कक्षा शेड्यूल कैलेंडर और लाइव वेब सहायता।',
  },
};

function detectInitialLanguage(): AppLanguage {
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved && VALID_LANGUAGES.has(saved)) {
      return saved as AppLanguage;
    }
    const nav = (typeof navigator !== 'undefined' ? navigator.language : 'pt').toLowerCase();
    if (nav === 'zh-tw' || nav === 'zh-hk' || nav === 'zh-mo' || nav.startsWith('zh-hant')) return 'zh-TW';
    if (nav.startsWith('zh')) return 'zh';
    if (nav.startsWith('ko')) return 'ko';
    if (nav.startsWith('ja')) return 'ja';
    if (nav.startsWith('de')) return 'de';
    if (nav.startsWith('sv')) return 'sv';
    if (nav.startsWith('fi')) return 'fi';
    if (nav.startsWith('nb') || nav.startsWith('nn') || nav.startsWith('no')) return 'no';
    if (nav.startsWith('da')) return 'da';
    if (nav.startsWith('it')) return 'it';
    if (nav.startsWith('nl')) return 'nl';
    if (nav.startsWith('pl')) return 'pl';
    if (nav.startsWith('ru')) return 'ru';
    if (nav.startsWith('tr')) return 'tr';
    if (nav.startsWith('ar')) return 'ar';
    if (nav.startsWith('hi')) return 'hi';
    if (nav.startsWith('es')) return 'es';
    if (nav.startsWith('fr')) return 'fr';
    if (nav.startsWith('en')) return 'en';
  } catch {
    // ignore
  }
  return 'pt';
}

interface LanguageContextType {
  language: AppLanguage;
  languageInfo: LanguageOption;
  setLanguage: (lang: AppLanguage) => void;
  tr: (pt: string, en: string, es?: string, fr?: string) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<AppLanguage>(detectInitialLanguage);

  const setLanguage = useCallback((lang: AppLanguage) => {
    setLanguageState(lang);
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
    } catch {
      // ignore
    }
  }, []);

  const languageInfo =
    APP_LANGUAGES.find((l) => l.code === language) || APP_LANGUAGES[0];

  // Keep HTML lang, SEO title/description, OpenGraph, Twitter & canonical URL synchronized
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const seo = SEO_METADATA[language] || SEO_METADATA.pt;
    document.documentElement.lang = languageInfo.htmlLang;
    document.title = seo.title;

    const setMeta = (selector: string, content: string) => {
      const el = document.querySelector(selector);
      if (el) el.setAttribute('content', content);
    };

    setMeta('meta[name="description"]', seo.description);
    setMeta('meta[property="og:title"]', seo.title);
    setMeta('meta[property="og:description"]', seo.description);
    setMeta('meta[property="og:locale"]', languageInfo.locale.replace('-', '_'));
    setMeta('meta[name="twitter:title"]', seo.title);
    setMeta('meta[name="twitter:description"]', seo.description);

    if (typeof window !== 'undefined') {
      const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
      let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
      if (!canonical) {
        canonical = document.createElement('link');
        canonical.rel = 'canonical';
        document.head.appendChild(canonical);
      }
      canonical.href = canonicalUrl;

      let ogUrl = document.querySelector('meta[property="og:url"]') as HTMLMetaElement | null;
      if (!ogUrl) {
        ogUrl = document.createElement('meta');
        ogUrl.setAttribute('property', 'og:url');
        document.head.appendChild(ogUrl);
      }
      ogUrl.content = canonicalUrl;
    }
  }, [language, languageInfo.htmlLang, languageInfo.locale]);

  const tr = useCallback(
    (pt: string, en: string, es?: string, fr?: string) => {
      if (language === 'pt') return pt;
      if (language === 'en') return en;
      if (language === 'es') return es || en;
      if (language === 'fr') return fr || en;
      return translateExtraLanguage(language, en);
    },
    [language]
  );

  return (
    <LanguageContext.Provider value={{ language, languageInfo, setLanguage, tr }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
};
