import { ASIAN1_A } from './asian1A.ts';
import { ASIAN1_B } from './asian1B.ts';
import { ASIAN2_A } from './asian2A.ts';
import { ASIAN2_B } from './asian2B.ts';
import { WEST_EU_A } from './westEuA.ts';
import { WEST_EU_B } from './westEuB.ts';
import { NORDIC1_A } from './nordic1A.ts';
import { NORDIC1_B } from './nordic1B.ts';
import { NORDIC2_A } from './nordic2A.ts';
import { NORDIC2_B } from './nordic2B.ts';
import { EAST_EU_A } from './eastEuA.ts';
import { EAST_EU_B } from './eastEuB.ts';

export type ExtraAppLanguage =
  | 'de'
  | 'it'
  | 'nl'
  | 'sv'
  | 'fi'
  | 'no'
  | 'da'
  | 'pl'
  | 'ru'
  | 'tr'
  | 'ja'
  | 'ko'
  | 'zh'
  | 'zh-TW'
  | 'ar'
  | 'hi';

type LangMap = Record<string, string>;

const buildMaps = (): Record<ExtraAppLanguage, LangMap> => {
  const maps: Record<ExtraAppLanguage, LangMap> = {
    de: {},
    it: {},
    nl: {},
    sv: {},
    fi: {},
    no: {},
    da: {},
    pl: {},
    ru: {},
    tr: {},
    ja: {},
    ko: {},
    zh: {},
    'zh-TW': {},
    ar: {},
    hi: {},
  };

  for (const [key, [ko, ja, zh]] of Object.entries(ASIAN1_A)) {
    maps.ko[key] = ko;
    maps.ja[key] = ja;
    maps.zh[key] = zh;
  }
  for (const [key, [ko, ja, zh]] of Object.entries(ASIAN1_B)) {
    maps.ko[key] = ko;
    maps.ja[key] = ja;
    maps.zh[key] = zh;
  }
  for (const [key, [zhTW, ar, hi]] of Object.entries(ASIAN2_A)) {
    maps['zh-TW'][key] = zhTW;
    maps.ar[key] = ar;
    maps.hi[key] = hi;
  }
  for (const [key, [zhTW, ar, hi]] of Object.entries(ASIAN2_B)) {
    maps['zh-TW'][key] = zhTW;
    maps.ar[key] = ar;
    maps.hi[key] = hi;
  }
  for (const [key, [de, it, nl]] of Object.entries(WEST_EU_A)) {
    maps.de[key] = de;
    maps.it[key] = it;
    maps.nl[key] = nl;
  }
  for (const [key, [de, it, nl]] of Object.entries(WEST_EU_B)) {
    maps.de[key] = de;
    maps.it[key] = it;
    maps.nl[key] = nl;
  }
  for (const [key, [sv, fi]] of Object.entries(NORDIC1_A)) {
    maps.sv[key] = sv;
    maps.fi[key] = fi;
  }
  for (const [key, [sv, fi]] of Object.entries(NORDIC1_B)) {
    maps.sv[key] = sv;
    maps.fi[key] = fi;
  }
  for (const [key, [no, da]] of Object.entries(NORDIC2_A)) {
    maps.no[key] = no;
    maps.da[key] = da;
  }
  for (const [key, [no, da]] of Object.entries(NORDIC2_B)) {
    maps.no[key] = no;
    maps.da[key] = da;
  }
  for (const [key, [pl, ru, tr]] of Object.entries(EAST_EU_A)) {
    maps.pl[key] = pl;
    maps.ru[key] = ru;
    maps.tr[key] = tr;
  }
  for (const [key, [pl, ru, tr]] of Object.entries(EAST_EU_B)) {
    maps.pl[key] = pl;
    maps.ru[key] = ru;
    maps.tr[key] = tr;
  }

  return maps;
};

export const EXTRA_TRANSLATIONS = buildMaps();

const CLASSES_IN_TEMPLATE: Record<ExtraAppLanguage, (labels: string) => string> = {
  de: (l) => `Unterricht in ${l}.`,
  it: (l) => `Lezioni di ${l}.`,
  nl: (l) => `Lessen in ${l}.`,
  sv: (l) => `Lektioner i ${l}.`,
  fi: (l) => `Tunnit aiheessa ${l}.`,
  no: (l) => `Timer i ${l}.`,
  da: (l) => `Timer i ${l}.`,
  pl: (l) => `Zajęcia: ${l}.`,
  ru: (l) => `Занятия: ${l}.`,
  tr: (l) => `${l} dersleri.`,
  ja: (l) => `${l}のレッスン。`,
  ko: (l) => `${l} 수업.`,
  zh: (l) => `${l}课程。`,
  'zh-TW': (l) => `${l}課程。`,
  ar: (l) => `دروس في ${l}.`,
  hi: (l) => `${l} की कक्षाएँ।`,
};

const HELLO_SUPPORT_TEMPLATE: Record<ExtraAppLanguage, (name: string) => string> = {
  de: (n) => `Hallo ${n}, wie geht es Ihnen? Wir haben Ihre Nachricht über den Online-Support erhalten.`,
  it: (n) => `Ciao ${n}, come stai? Abbiamo ricevuto il tuo contatto tramite l'assistenza online.`,
  nl: (n) => `Hallo ${n}, hoe gaat het? We hebben uw bericht via de online support ontvangen.`,
  sv: (n) => `Hej ${n}, hur mår du? Vi har tagit emot din kontakt via onlinesupporten.`,
  fi: (n) => `Hei ${n}, mitä kuuluu? Saimme yhteydenottosi verkkotuen kautta.`,
  no: (n) => `Hei ${n}, hvordan går det? Vi har mottatt henvendelsen din via nettsupport.`,
  da: (n) => `Hej ${n}, hvordan går det? Vi har modtaget din henvendelse via onlinesupport.`,
  pl: (n) => `Cześć ${n}, jak się masz? Otrzymaliśmy Twoją wiadomość z pomocy online.`,
  ru: (n) => `Здравствуйте, ${n}! Как ваши дела? Мы получили ваше обращение в онлайн-поддержку.`,
  tr: (n) => `Merhaba ${n}, nasılsınız? Çevrimiçi destek üzerinden mesajınızı aldık.`,
  ja: (n) => `${n}様、こんにちは。オンラインサポートよりお問い合わせを受け付けました。`,
  ko: (n) => `안녕하세요 ${n}님, 온라인 고객지원을 통해 문의를 접수했습니다.`,
  zh: (n) => `您好 ${n}，请问有什么可以帮您？我们已收到您的在线客服咨询。`,
  'zh-TW': (n) => `您好 ${n}，請問有什麼可以協助您？我們已收到您的線上客服諮詢。`,
  ar: (n) => `مرحباً ${n}، كيف حالك؟ لقد تلقينا رسالتك عبر الدعم الإلكتروني.`,
  hi: (n) => `नमस्ते ${n}, आप कैसे हैं? हमें ऑनलाइन सहायता के माध्यम से आपका संदेश प्राप्त हुआ है।`,
};

export function translateExtraLanguage(lang: ExtraAppLanguage, en: string): string {
  const map = EXTRA_TRANSLATIONS[lang];
  if (map[en]) return map[en];

  const classesMatch = /^Classes in (.+)\.$/.exec(en);
  if (classesMatch) {
    return CLASSES_IN_TEMPLATE[lang](classesMatch[1]);
  }

  const helloMatch = /^Hello (.+), how are you\? We received your contact via online support\.$/.exec(en);
  if (helloMatch) {
    return HELLO_SUPPORT_TEMPLATE[lang](helloMatch[1]);
  }

  return en;
}
