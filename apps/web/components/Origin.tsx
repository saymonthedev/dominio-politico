"use client";
import { useEffect } from "react";
import { ORIGIN_COOKIE, originOf } from "@/lib/origin";
import { hasSession } from "./AuthAware";

/**
 * Primeira visita: guarda por 30 dias só o nome do site ou aplicativo que trouxe a pessoa, para o
 * cadastro anotar na conta (lib/origin.ts). Vale a primeira origem conhecida, e quem já tem conta não
 * recebe nada.
 */
export function Origin() {
  useEffect(() => {
    if (hasSession() || new RegExp(`(?:^|;\\s*)${ORIGIN_COOKIE}=`).test(document.cookie)) return;
    const origin = originOf({
      referrer: document.referrer,
      utm: new URLSearchParams(location.search).get("utm_source"),
      agent: navigator.userAgent,
      host: location.hostname,
    });
    if (origin) document.cookie = `${ORIGIN_COOKIE}=${origin}; max-age=${30 * 86_400}; path=/; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
  }, []);
  return null;
}
