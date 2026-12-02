import "./load-env";
import { db } from "../lib/db";
import { partirReagendasHistoricas } from "../lib/calendly/partir-reagendas-historicas";
import { actorDelScript } from "./actor";

async function main() {
  const aplicar = process.argv.slice(2).includes("--aplicar");
  const actorId = aplicar ? await actorDelScript(db) : undefined;
  const reporte = await partirReagendasHistoricas(db, { aplicar, actorId });
  console.table(reporte.porProgramaMes);
  console.table(reporte.porProgramaDia);
  console.log(reporte);
  console.log(aplicar
    ? `${reporte.filasCreadas} citas históricas creadas.`
    : `Simulación: ${reporte.filasACrear} citas históricas; no se escribió nada.`);
}

main().then(() => process.exit(0)).catch((error) => {
  console.error("No se pudieron partir las reagendas históricas:", error);
  process.exit(1);
});
