# Handoff de instalación autónoma en agente — agnte-sandbox
Fecha: 2026-12-03. Estado inicial según README de main: Contratos y fake provider; aislamiento Docker no certificado. Brecha prioritaria: Worker aislado, seguridad y tests de contención.

## Mandato a Codex
Trabaja SOLO en este repositorio. Examina main, ramas exclusivas, código real, dependencias, tests, SDKs, APIs, CI y SHA. Lee el repositorio agente exclusivamente para descubrir interfaces existentes; NO modifiques agente, ni despliegues, ni actives efectos reales.

Construye matriz de capacidades por dominio, SOP, contrato, pruebas, proveedor y estado DECLARED/INSTALLED/CONNECTED/VERIFIED/ENABLED; no declares operativas las capacidades documentales. Audita proveedores Composio, MCP y APIs directas, scopes, cuentas, credenciales y secretos necesarios, sin almacenar secretos. Reutiliza identidad, kernel, autorización, runtime y auditoría del host; no crees un segundo kernel.

Diseña y ejecuta en este repo, tras diagnóstico, oleadas: P0 inventario y compatibilidad; P1 manifiesto versionado y exportaciones tipadas; P2 SDK/HTTP o adaptador host y mecanismo de instalación idempotente; P3 conectores opt-in; P4 tests de instalación limpia, healthcheck, contrato, tenant isolation, denegación por defecto y rollback. Enumera archivos/hunks y dependencias antes de cambios. Documenta comandos reproducibles, matriz de bloqueos y GO/NO_GO. Si la interfaz del host no permite instalar sin tocarlo, registra la incompatibilidad y propón contrato mínimo sin modificar el padre.

El resultado debe permitir instalar o registrar este módulo sin afirmar capacidades no verificadas. La instalación no concede permisos ni habilita efectos externos.
