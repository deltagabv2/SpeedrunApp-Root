import { useSyncExternalStore } from "react";
import en from "./locales/en.json";
import es from "./locales/es.json";

export type Language = "en" | "fr" | "es";
export type LanguageChoice = Language | "auto";
const storageKey = "speedruncompetition:language";
const dictionaries: Record<"en" | "es", Record<string, string>> = { en, es };
const listeners = new Set<() => void>();

function readChoice(): LanguageChoice {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved === "en" || saved === "fr" || saved === "es") return saved;
  } catch { /* Storage may be unavailable in the host. */ }
  return "auto";
}

function detectedLanguage(): Language {
  const primary = (navigator.language || "").toLowerCase().split(/[-_]/)[0];
  return primary === "fr" || primary === "es" ? primary : "en";
}

let choice = readChoice();
let language: Language = choice === "auto" ? detectedLanguage() : choice;
function updateDocument() { document.documentElement.lang = language; }
updateDocument();

export function getLanguage(): Language { return language; }
export function locale(): string { return { en: "en-US", fr: "fr-FR", es: "es-ES" }[language]; }

export function t(text: string): string {
  return language === "fr" ? text : dictionaries[language][text] ?? text;
}

export function format(text: string, ...values: string[]): string {
  return t(text).replace(/\{(\d+)\}/g, (match, index: string) => values[Number(index)] ?? match);
}

function notify() {
  language = choice === "auto" ? detectedLanguage() : choice;
  updateDocument();
  listeners.forEach((listener) => listener());
}

export function setLanguageChoice(value: LanguageChoice) {
  choice = value;
  try {
    if (value === "auto") localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, value);
  } catch { /* Keep the choice for this session. */ }
  notify();
}

window.addEventListener("languagechange", notify);
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function useLanguage(): LanguageChoice {
  return useSyncExternalStore(subscribe, () => choice + ":" + language).split(":")[0] as LanguageChoice;
}
