import { redirect } from "next/navigation";
import { paginaConRol } from "@/lib/auth/page-guards";
import { hrefDeTranscribir } from "@/lib/media/pestanas";

export default async function GuionesDeMediaPage() {
  await paginaConRol("media", "gerente");
  redirect(hrefDeTranscribir({}));
}
