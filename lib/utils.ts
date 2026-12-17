import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export async function withRetry<T>(fn: () => Promise<T>, retries = 3, delay = 1000): Promise<T> {
  try {
    return await fn();
  } catch (err: unknown) {
    const error = err as { status?: number; message?: string; name?: string; code?: string };
    const isNetworkError = 
      !error.status || // No status often means network failure
      error.message?.includes('fetch') || 
      error.message?.includes('NetworkError') || 
      error.message?.includes('Failed to fetch') ||
      error.message?.includes('TypeError') ||
      error.code === 'PGRST301' || // JWT expired (sometimes retry helps if it's a glitch)
      error.code === 'ECONNRESET';

    if (retries > 0 && isNetworkError) {
      console.warn(`[RETRY] Falha na rede (${error.message || error.code}), tentando novamente em ${delay}ms... (${retries} tentativas restantes)`);
      await new Promise(resolve => setTimeout(resolve, delay));
      return withRetry(fn, retries - 1, delay * 2);
    }
    throw error;
  }
}

export function normalizeText(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .replace(/^\ufeff/, "") // Remove BOM
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // Remove accents
    .toUpperCase()
    .trim();
}

export function formatName(name: string | null | undefined): string {
  if (!name) return "";
  const lowercasePrepositions = ["de", "da", "do", "das", "dos", "e"];
  return name
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((word, index, arr) => {
      if (word.length === 0) return "";
      if (lowercasePrepositions.includes(word) && index > 0 && index < arr.length - 1) {
        return word;
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

export function formatShortName(name: string | null | undefined): string {
  if (!name) return "Não informado";
  let cleanName = name.trim();
  if (cleanName.includes("@")) {
    cleanName = cleanName.split("@")[0].replace(/[._-]/g, " ");
  }
  const parts = cleanName.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "Não informado";
  if (parts.length === 1) return parts[0].toUpperCase();
  const firstName = parts[0].toUpperCase();
  const lastName = parts[parts.length - 1].toUpperCase();
  return `${firstName} ${lastName.charAt(0)}.`;
}

export function isArthurVieciliName(value?: string | null): boolean {
  if (!value) return false;
  const norm = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  return norm.includes("arthur") && norm.includes("viecili");
}

export function isPJActingAsEstagio(
  userOrName?:
    | string
    | {
        nome?: string | null;
        name?: string | null;
        nome_completo?: string | null;
        username?: string | null;
        email?: string | null;
      }
    | null
): boolean {
  if (!userOrName) return false;
  if (typeof userOrName === "string") {
    return isArthurVieciliName(userOrName);
  }
  return Boolean(
    isArthurVieciliName(userOrName.nome) ||
      isArthurVieciliName(userOrName.name) ||
      isArthurVieciliName(userOrName.nome_completo) ||
      isArthurVieciliName(userOrName.username) ||
      isArthurVieciliName(userOrName.email)
  );
}
