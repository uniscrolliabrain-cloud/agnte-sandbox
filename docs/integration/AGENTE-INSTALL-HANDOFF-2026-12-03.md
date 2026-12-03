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

## Macroturno de código · 2026-12-03

- Base inspeccionada: `51ca035f585324de254614f140807cc168ab574e`.
- Paquete declarativo: `@agntia-install/agnte-sandbox`, en `integration/agente-module`. Expone el manifiesto y calcula huellas de artefactos previamente construidos. El host conserva registro, identidad, permisos, auditoría y ejecución.
- Fuentes reutilizadas: `src/index.ts`, `docs/architecture.md`.
- Estado: DECLARED. Pendientes las pruebas en consumidor aislado, la certificación y la decisión GO/NO_GO.
- Pendiente de integración: El host debe aportar autorización y el backend de aislamiento. La publicación del descriptor no registra proveedores de ejecución.

### Conectores y acciones manuales

- Esta entrega no configura cuentas ni conectores.

### Empaquetado y rollback

Construir el paquete declarativo con `npm pack ./integration/agente-module --ignore-scripts`. En el macroturno de verificación, instalar el tarball en un consumidor temporal e importar `@agntia-install/agnte-sandbox`. Para revertir el ensayo, quitar la dependencia y restaurar el lockfile desde el punto de partida del consumidor. Los artefactos de servicio usan sus mecanismos nativos. La huella SHA-256 identifica bytes y requiere cotejo con procedencia fiable antes de instalar.

## Macroturno de verificación · 2026-12-03

- **GO condicionado.** Typecheck, build, 5 tests con proveedor simulado e importación del tarball pasaron.
- Base de campaña en GitHub: `084855fd34433d197d2936f934c9689550f4ccb2`.
- Evidencia común: Empaquetado npm del módulo declarativo, instalación offline en un consumidor temporal, importación ESM, estados deshabilitados, huellas reproducibles con ficheros sintéticos, rechazo de entradas inválidas y retirada del paquete comprobados.
- Pendiente: Aislamiento real, backend y autorización de trabajos requieren validación independiente.
- La calificación corresponde al alcance indicado. La integración con el registro y las autorizaciones de agente queda pendiente. Sin cambios de estado en el host, conectores reales ni despliegue.
