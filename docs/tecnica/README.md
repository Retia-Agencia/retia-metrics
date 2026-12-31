# Documentación técnica del CRM de Retia

Esta documentación explica cómo está construido, cómo se opera y cómo se integra el CRM de Retia, junto con la máquina de referentes que alimenta su trabajo de contenido.

El CRM (sistema de gestión de clientes) es una aplicación web interna. Recibe a las personas interesadas en los programas de Retia, acompaña su venta hasta el pago y calcula las cifras comerciales. La máquina de referentes es un sistema aparte que encuentra videos de redes sociales, los transcribe y los entrega al equipo de contenido para que los califique.

> [!NOTE]
> Este repositorio es público. Las cuentas, los costos, los dueños y los identificadores de cada servicio están solo en la versión privada de este documento, que administra Retia.

## Mapa del sistema

El siguiente diagrama resume quién habla con quién. El detalle está en [Arquitectura](./03-arquitectura.md).

```mermaid
flowchart LR
  accTitle: Mapa del sistema
  personas["Interesados"] -->|"HTTPS"| forms["Formularios y agenda"]
  forms -->|"Webhook firmado"| crm["CRM de Retia"]
  pagos["Pasarela de pagos"] -->|"Webhook"| crm
  crm <-->|"API HTTPS"| meta["Meta: anuncios y conversiones"]
  equipo["Equipo de Retia"] -->|"Navegador, HTTPS"| crm
  ia["Asistente de IA del usuario"] -->|"MCP sobre HTTPS"| crm
  juanito["Juanito, bot de WhatsApp"] -->|"Consulta HTTPS con secreto"| crm
  juanito -->|"WhatsApp"| equipo
  motor["Máquina de referentes"] -->|"Videos por calificar"| equipo
  motor -.->|"Copia manual de contenido"| crm
```

*Mapa del sistema. MCP es Model Context Protocol, el protocolo con el que un asistente de IA consulta otros sistemas.*

## Empezar según quién eres

| Eres | Lee, en este orden | Con eso puedes |
|---|---|---|
| Integrador externo: quieres enviar o consultar datos | [API, webhooks y MCP](./06-api-webhooks-mcp.md), [Integraciones](./05-integraciones.md), [Usuarios y permisos](./07-usuarios-y-permisos.md) | Saber qué puertas existen, cómo se autentican y qué tocaría construir |
| Desarrollador que recibe el sistema | [Arquitectura](./03-arquitectura.md), [Datos](./04-datos.md), [Operación](./09-operacion.md), [Pendientes y fallas](./11-pendientes-y-fallas.md) | Correrlo en local, cambiarlo, publicarlo y diagnosticarlo |
| Gerencia | [Módulos](./01-modulos.md), [Automatizaciones](./08-automatizaciones.md), [Servicios](./10-servicios-y-costos.md), [Pendientes y fallas](./11-pendientes-y-fallas.md) | Entender qué hace, qué corre solo, de qué depende y qué falta |
| Quien administra accesos | [Usuarios y permisos](./07-usuarios-y-permisos.md) | Escoger el rol correcto para cada persona |

## Páginas

| Página | Qué responde |
|---|---|
| [01. Módulos](./01-modulos.md) | Qué hace cada pantalla del CRM |
| [02. Máquina de referentes](./02-maquina-de-referentes.md) | Qué hace cada pieza, cómo corre y cómo se relaciona con el CRM |
| [03. Arquitectura](./03-arquitectura.md) | Con qué está hecho, dónde vive y por qué se decidió así |
| [04. Datos](./04-datos.md) | Qué se guarda, cómo se relaciona y qué reglas no se rompen |
| [05. Integraciones](./05-integraciones.md) | Con qué servicios habla y qué pasa si uno se cae |
| [06. API, webhooks y MCP](./06-api-webhooks-mcp.md) | Referencia de cada puerta de entrada |
| [07. Usuarios y permisos](./07-usuarios-y-permisos.md) | Qué ve y qué cambia cada rol |
| [08. Automatizaciones](./08-automatizaciones.md) | Qué corre solo, a qué hora y cómo saber si falló |
| [09. Operación](./09-operacion.md) | Cómo cambiar, publicar, devolver y diagnosticar |
| [10. Servicios y credenciales](./10-servicios-y-costos.md) | Qué servicio se usa y dónde vive cada credencial |
| [11. Pendientes y fallas](./11-pendientes-y-fallas.md) | Lo que falta o falla hoy, separado de lo que existe |
| [12. Glosario](./12-glosario.md) | Qué significa cada término |

## Cómo leer estas páginas

Cada página describe lo que el código hace a finales de diciembre de 2026. Si una página y el código se contradicen, manda el código. Si dos documentos se contradicen sobre lo que el sistema debería hacer, manda la decisión de arquitectura vigente, que está en el [índice de decisiones](../adr/README.md).

Las horas son de Bogotá (UTC−5, sin horario de verano) salvo que se diga lo contrario.

## Ver también

- [Visión del producto](../overview.md)
- [Índice de decisiones de arquitectura](../adr/README.md)
- [Manual de uso para el equipo comercial](../manual-gestion-comercial.md)
