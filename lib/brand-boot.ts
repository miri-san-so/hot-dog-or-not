import { BRAND_PROPERTY, BRAND_STORAGE_KEY, MIN_TEXT_CONTRAST, ON_COLOR } from "@/lib/constants";

/*
 * The brand boot script on its own, with no browser-only imports, so app/layout.tsx (a Server
 * Component) can render it. lib/brand-store.ts re-exports it.
 * When shared branding is on, the store caches the shared accent under the same key, so the
 * shared colour also applies before the first paint.
 */

/**
 * Script that runs before the first paint so a saved accent applies without a flash.
 * It mirrors `normalizeHex` and `pickOnColor` in lib/brand-color.ts and must stay dependency free.
 */
export const BRAND_BOOT_SCRIPT = `(function(){try{var saved=JSON.parse(localStorage.getItem(${JSON.stringify(
  BRAND_STORAGE_KEY,
)})||"{}")||{};var accent=saved.accent;if(typeof accent!=="string"||!/^#[0-9a-f]{6}$/i.test(accent)){return;}accent=accent.toLowerCase();var luminance=function(hex){var total=0;var weights=[0.2126,0.7152,0.0722];for(var index=0;index<3;index++){var channel=parseInt(hex.slice(1+index*2,3+index*2),16)/255;total+=weights[index]*(channel<=0.03928?channel/12.92:Math.pow((channel+0.055)/1.055,2.4));}return total;};var contrast=function(first,second){var one=luminance(first);var two=luminance(second);return (Math.max(one,two)+0.05)/(Math.min(one,two)+0.05);};var onDark=contrast(accent,${JSON.stringify(
  ON_COLOR.dark,
)});var onLight=contrast(accent,${JSON.stringify(ON_COLOR.light)});var onAccent=Math.max(onDark,onLight)<${MIN_TEXT_CONTRAST}?${JSON.stringify(
  ON_COLOR.black,
)}:(onDark>=onLight?${JSON.stringify(ON_COLOR.dark)}:${JSON.stringify(
  ON_COLOR.light,
)});var style=document.documentElement.style;style.setProperty(${JSON.stringify(
  BRAND_PROPERTY.accent,
)},accent);style.setProperty(${JSON.stringify(BRAND_PROPERTY.onAccent)},onAccent);}catch(error){}})();`;
