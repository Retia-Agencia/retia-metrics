-- Ticket 520, tiempo 2: se borra abonos.concepto y el enum concepto_abono. El tiempo 1 (PR #172) dejo de escribir 'adicional' y en
-- produccion hay 0 abonos con ese concepto, asi que todo abono es ya un pago del valor vendido y el filtro `concepto = 'ticket'`
-- de la venta sobraba. Cuatro vistas leen la columna: crm_definicion.ventas y .abonos, y las del MCP encima de ellas. Se recrean
-- sin `concepto` con la definicion vigente de la 0160 (ninguna migracion posterior las toco), mismo orden de columnas, mismo
-- security_barrier y el mismo GRANT al agente; crm_definicion sigue sin concederse a mcp_lectura_login. Primero las vistas, luego la columna.
SET lock_timeout = '5s';--> statement-breakpoint
DROP VIEW mcp_lectura.ventas, mcp_lectura.abonos;--> statement-breakpoint
DROP VIEW crm_definicion.ventas, crm_definicion.abonos;--> statement-breakpoint
-- La venta se fecha por el dia del PRIMER PAGO (abono vigente mas antiguo, Bogota); sin abono, por el dia de la etapa.
CREATE VIEW crm_definicion.ventas AS
SELECT d.id AS id_del_deal, d.lead_id AS id_del_lead, d.program_id AS programa_id, p.slug AS programa,
  f.dia, date_trunc('week', f.dia::timestamp)::date AS semana, date_trunc('month', f.dia::timestamp)::date AS mes,
  CASE WHEN s.id IS NULL THEN 'sin_envio_origen' ELSE crm_definicion.utm_area(s.utm_source, s.utm_medium, d.program_id, s.utm_id, s.respuestas) END AS area,
  CASE WHEN s.id IS NULL THEN 'sin_envio_origen' ELSE mcp_lectura.utm_canal(s.utm_source) END AS canal,
  CASE WHEN s.id IS NULL THEN 'sin_envio_origen' ELSE mcp_lectura.utm_cuenta(s.utm_source) END AS cuenta,
  d.owner_user_id AS dueno, u.nombre AS dueno_nombre,
  d.cohort_id AS cohorte_id, co.codigo AS cohorte, d.etapa::text AS etapa,
  d.valor_vendido_usd, f.dia AS dia_de_venta, e.dia_de_etapa, l.email_normalizado AS correo, l.nombre AS nombre
FROM (
  SELECT h.deal_id, min(h.fecha) AS fecha_venta
  FROM public.deal_etapa_historial h
  WHERE h.a::text IN ('ganado_parcial', 'ganado_completo')
    AND NOT EXISTS (
      SELECT 1 FROM public.deal_etapa_historial r
      WHERE r.deal_id = h.deal_id
        AND r.de::text IN ('ganado_parcial', 'ganado_completo')
        AND r.a::text IN ('potencial', 'registrado', 'en_gestion', 'contactado', 'calificado', 'agendado', 'atendido', 'compromiso_verbal')
        AND r.fecha > h.fecha)
  GROUP BY h.deal_id
) v
JOIN public.deals d ON d.id = v.deal_id AND d.cortesia = false AND d.etapa::text IN ('ganado_parcial', 'ganado_completo') AND d.anulado_en IS NULL
JOIN public.programs p ON p.id = d.program_id
LEFT JOIN public.submissions s ON s.id = d.submission_origen_id
LEFT JOIN public.leads l ON l.id = d.lead_id
LEFT JOIN public.users u ON u.id = d.owner_user_id
LEFT JOIN public.cohorts co ON co.id = d.cohort_id
CROSS JOIN LATERAL (SELECT (v.fecha_venta AT TIME ZONE 'America/Bogota')::date AS dia_de_etapa) e
CROSS JOIN LATERAL (SELECT min(a.fecha) AS primer_pago FROM public.abonos a WHERE a.deal_id = d.id AND a.anulado_en IS NULL) pp
CROSS JOIN LATERAL (SELECT coalesce(pp.primer_pago, e.dia_de_etapa) AS dia) f;--> statement-breakpoint
CREATE VIEW crm_definicion.abonos AS
SELECT a.id AS id_del_abono, a.deal_id AS id_del_deal, a.program_id AS programa_id, p.slug AS programa,
  a.fecha AS dia, date_trunc('week', a.fecha::timestamp)::date AS semana, date_trunc('month', a.fecha::timestamp)::date AS mes,
  a.moneda, a.monto, a.plataforma_id AS plataforma,
  a.registrado_por_user_id AS registrado_por, ur.nombre AS registrado_por_nombre,
  d.owner_user_id AS dueno, uo.nombre AS dueno_nombre,
  d.cohort_id AS cohorte_id, co.codigo AS cohorte, d.etapa::text AS etapa_del_deal,
  (d.anulado_en IS NULL) AS deal_vigente, l.email_normalizado AS correo, l.nombre AS nombre
FROM public.abonos a
JOIN public.deals d ON d.id = a.deal_id
JOIN public.programs p ON p.id = a.program_id
LEFT JOIN public.leads l ON l.id = d.lead_id
LEFT JOIN public.users ur ON ur.id = a.registrado_por_user_id
LEFT JOIN public.users uo ON uo.id = d.owner_user_id
LEFT JOIN public.cohorts co ON co.id = d.cohort_id
WHERE a.anulado_en IS NULL;--> statement-breakpoint
CREATE VIEW mcp_lectura.ventas WITH (security_barrier = true) AS
SELECT d.id_del_deal, d.id_del_lead, d.programa_id, d.programa, d.dia, d.semana, d.mes, d.area, d.canal, d.cuenta,
  CASE WHEN al.ve_equipo THEN d.dueno END AS dueno,
  CASE WHEN al.ve_equipo THEN d.dueno_nombre END AS dueno_nombre,
  d.cohorte_id, d.cohorte, d.etapa, d.valor_vendido_usd, d.dia_de_venta, d.dia_de_etapa, d.correo, d.nombre
FROM crm_definicion.ventas d
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.programa_id;--> statement-breakpoint
CREATE VIEW mcp_lectura.abonos WITH (security_barrier = true) AS
SELECT d.id_del_abono, d.id_del_deal, d.programa_id, d.programa, d.dia, d.semana, d.mes, d.moneda, d.monto, d.plataforma,
  CASE WHEN al.ve_equipo THEN d.registrado_por END AS registrado_por,
  CASE WHEN al.ve_equipo THEN d.registrado_por_nombre END AS registrado_por_nombre,
  CASE WHEN al.ve_equipo THEN d.dueno END AS dueno,
  CASE WHEN al.ve_equipo THEN d.dueno_nombre END AS dueno_nombre,
  d.cohorte_id, d.cohorte, d.etapa_del_deal, d.deal_vigente, d.correo, d.nombre
FROM crm_definicion.abonos d
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.programa_id;--> statement-breakpoint
GRANT SELECT ON mcp_lectura.ventas, mcp_lectura.abonos TO mcp_lectura_login;--> statement-breakpoint
ALTER TABLE "abonos" DROP COLUMN "concepto";--> statement-breakpoint
DROP TYPE "public"."concepto_abono";
