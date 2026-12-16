import { STORAGE } from "@/lib/config";

// Sahifa chizilishidan OLDIN ishlaydi: qorong'i mavzu tanlangan bo'lsa oq "chaqnash" bo'lmaydi.
// Qiymatlar: "light" | "dark" | "system" (standart — tizim sozlamasi).
const SCRIPT = `(function(){try{var p=localStorage.getItem(${JSON.stringify(STORAGE.theme)})||"system";var d=p==="dark"||(p!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.classList.toggle("dark",d);r.style.colorScheme=d?"dark":"light";}catch(e){}})();`;

export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}
