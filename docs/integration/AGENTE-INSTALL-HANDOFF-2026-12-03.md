# Mini auditoría + campaña de instalación — agnte-sandbox
2026-12-03. Auditoría estática README/package.json; tests NO ejecutados. agente NO modificado.

## Hallazgo
@agntia/sandbox alpha, exports dist, private:true, tests fake provider; aislamiento Docker no certificado.
## Campaña propia
P1 freeze lockfile y validar pack; P2 worker aislado sin Docker socket host; P3 contrato con agente deny-by-default; P4 pruebas adversariales y terminación.

## Oleadas/patchsets
- P0 Inventario: SHAs, main/ramas exclusivas, archivos reales, contratos, scripts, CI, dependencias, APIs y compatibilidad host en SOLO LECTURA. Proponer hunks con rutas reales antes de escribir.
- P1 Manifest versionado: dominios, SOPs, capacidades y estados DECLARED/INSTALLED/CONNECTED/VERIFIED/ENABLED; no publicar capacidades falsas.
- P2 SDK/adaptador/instalador idempotente: reutilizar el código existente; construir únicamente huecos; no modificar agente.
- P3 Conectores: matriz por SOP de Composio/MCP/API directa, scopes, cuentas, secretos, proveedor, dry-run y aprobaciones. Opt-in y sin credenciales reales.
- P4 Certificación: typecheck, build, tests, consumidor temporal, aislamiento tenant, deny-by-default, healthcheck, rollback y GO/NO_GO.

## Prompt Codex
En agnte-sandbox, primero contrasta README con código, ejecuta auditoría de ramas y propone patchsets/hunks sin duplicar funcionalidades. Implementa solo cambios seguros en este repositorio. agente se consulta en modo lectura y nunca se cambia. Si una interfaz del host falta, documenta el bloqueo. No despliegues ni habilites efectos externos. Entrega comandos, evidencias y plan de reversión.
