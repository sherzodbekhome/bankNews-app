import { BASE_PATH } from "@/lib/config";
import { LANGS, LANG_NAMES, DEFAULT_LANG } from "@/i18n/config";

// Statik hostingda server yo'naltirishi yo'q — shuning uchun:
//  1) JS brauzer tiliga qarab darhol yo'naltiradi (ru → /ru/, en → /en/, qolgani → /uz/)
//  2) JS o'chiq bo'lsa meta refresh /uz/ ga olib boradi
//  3) Har ehtimolga qarshi uchta havola ko'rinadi
const REDIRECT_SCRIPT = `(function(){var b=${JSON.stringify(BASE_PATH)};var l=(navigator.languages&&navigator.languages[0]||navigator.language||"").toLowerCase();var t=l.indexOf("ru")===0?"ru":l.indexOf("en")===0?"en":"uz";location.replace(b+"/"+t+"/");})();`;

export default function RootPage() {
  return (
    <>
      <meta httpEquiv="refresh" content={`1; url=${BASE_PATH}/${DEFAULT_LANG}/`} />
      <script dangerouslySetInnerHTML={{ __html: REDIRECT_SCRIPT }} />
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-2xl font-bold">BankNews</p>
        <nav className="flex gap-3">
          {LANGS.map((lang) => (
            <a key={lang} href={`${BASE_PATH}/${lang}/`} hrefLang={lang} className="rounded-xl border border-line px-4 py-2 font-semibold hover:bg-surface-2">
              {LANG_NAMES[lang]}
            </a>
          ))}
        </nav>
      </main>
    </>
  );
}
