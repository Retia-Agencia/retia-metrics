import { after } from "next/server";
import { db } from "@/lib/db";
import { avanzarCruces } from "./cola-de-cruces";
import { avanzarCola } from "./cola-de-transcripcion";
import { completarFichas } from "./fichas-de-video";

/** Avanza una cola después de responder. Se llama con la transacción ya cerrada; si esto se cae, el cron recoge lo que quede. */
function empujar(cual: string, avanzar: () => Promise<unknown>): void {
  after(async () => {
    try {
      await avanzar();
    } catch (error) {
      console.error(`[${cual}] la cola falló después de responder`, error instanceof Error ? error.message : error);
    }
  });
}

export const empujarTranscripciones = () => empujar("transcribir", () => avanzarCola(db));
export const empujarFichas = () => empujar("ficha", () => completarFichas(db));
export const empujarCruces = () => empujar("cruce", () => avanzarCruces(db));
