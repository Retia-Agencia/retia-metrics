import { after } from "next/server";
import { db } from "@/lib/db";
import { avanzarCola } from "./cola-de-transcripcion";

/** Avanza la cola después de responder. Se llama con la transacción ya cerrada; si esto se cae, el cron recoge lo que quede. */
export function empujarTranscripciones(): void {
  after(async () => {
    try {
      await avanzarCola(db);
    } catch (error) {
      console.error("[transcribir] la cola falló después de responder", error instanceof Error ? error.message : error);
    }
  });
}
