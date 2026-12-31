---
id: 521
etapa: plataforma
serves: "pedido de desarrollo del 7-dic · restricción rol-en-servidor (la allowlist `users` no cambia)"
depends: []
status: done  # 8-dic: desarrollo confirma que gerencia ya entra
---

# 521 · El login pide el selector de cuenta de Google

## Por qué

Gerencia (CEO, gerente) no lograba entrar. Medido el 7-dic: su fila en `users` está bien (gerente, activo) y con
«ver como» su perfil carga el Hub sin error. Google acepta el cliente y el `redirect_uri`, pero el pedido de
autorización no llevaba `prompt=select_account`: Google entra con la cuenta que el navegador tenga abierta y no deja
elegir otra. Gerencia tiene otra cuenta de Google de trabajo distinta a la registrada. Además, el 2-dic 19:14 hubo un
`[auth][error] AccessDenied` (correo fuera de `users`) sin forma de saber qué correo era.

## Qué se hizo

1. `lib/auth/config.ts`: el proveedor Google pide siempre el selector de cuenta (sigue apto para edge).
2. `lib/auth/revalidacion.ts`: `puedeIniciarSesion` loguea una línea al rechazar, con prefijo
   `[auth] ingreso rechazado:`, el motivo (inactivo o no está en `users`) y el correo enmascarado (`da***@gmail.com`).
   Nunca el correo completo.
3. `app/login/page.tsx`: el mensaje de `AccessDenied` dice qué hacer (elegir en el selector la cuenta dada de alta).
   Sin correo en la URL ni en la página.
4. `docs/operations.md` §1: cada gerente tiene su cuenta; cómo diagnosticar un rechazo con `vercel logs`.
5. Test en `tests/revalidacion-sesion.test.ts`.

## Done cuando

- [x] PR en main con CI verde. *(8-dic, auditoría: #166 (02a0e9e7) mergeado el 7-dic 18:52 UTC, los 11 checks en SUCCESS.)*
- [x] Gerencia entra en producción (verificación de desarrollo). *(8-dic: desarrollo confirma que el login de gerencia ya sirve.)*
