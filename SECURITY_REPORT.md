# SECURITY_REPORT.md - WolfTeI Autogestión

## 1. Auditoría de Stack y Dependencias

| Tecnología / Dependencia | Propósito en el Proyecto | Contribución a la Seguridad |
| :--- | :--- | :--- |
| **Angular v22** | Framework SPA con Standalone Components | Protección nativa contra Cross-Site Scripting (XSS) mediante contexto de interpolación segura y enlaces de propiedades DOM tipados. |
| **Firebase JS SDK (v10+)** | Conexión directa a Google Cloud Firestore y Auth | Aislamiento y comunicación cifrada de nivel bancario (TLS 1.3). SDK modular que evita inclusión de código no utilizado (tree-shaking). |
| **Firebase Authentication** | Gestión descentralizada de identidades | Almacenamiento y verificación de contraseñas mediante hashing scrypt seguro de Google, con tokens JWT / ID Tokens firmados con rotación periódica automática. |
| **Google Cloud Firestore** | Base de datos documental NoSQL serverless | Control granular de acceso por documento y atributo validado en el borde mediante `firestore.rules`. Protección nativa contra inyecciones SQL/NoSQL. |
| **Tauri v2** | Entorno de ejecución Desktop (Rust) | Restricción estricta de IPC entre la webview y el sistema operativo, impidiendo acceso a comandos arbitrarios del sistema y delimitando el origen. |
| **tauri-plugin-updater** | Actualizaciones automáticas y seguras | Verificación criptográfica de binarios con firma digital ED25519 (`pubkey`), previniendo ejecución de ejecutables maliciosos o adulterados (OWASP A08). |
| **tauri-plugin-notification** | Notificaciones nativas del sistema operativo | Aislamiento de permisos en el manifest de capacidades (`capabilities/default.json`), sin acceso no autorizado a APIs de sistema operativo. |
| **tauri-plugin-single-instance** | Bloqueo de múltiples instancias de ejecución | Impide la apertura concurrente de procesos duplicados mediante mutex/IPC local del sistema operativo, evitando conflictos de estado, sesiones o listeners duplicados (OWASP A04). |
| **reqwest + url + regex (Rust)** | Cliente HTTPS TLS 1.3 para tiendas, feriados, Firestore REST e Identity Toolkit (`firestore_rest.rs`, `firebase_auth_rest.rs`) | Cliente HTTPS TLS 1.3 con `Policy::none()`, validación estricta de segmentos contra path-traversal (OWASP A01/A03) y lista blanca anti-SSRF exclusiva para tiendas, feriados AR, `firestore.googleapis.com` e `identitytoolkit.googleapis.com` (OWASP A10). |
| **Motor Backend RBAC & Agenda (Rust)** | `core::politica_acceso`, `core::motor_agenda`, `core::estado_backend` | Evalúa identidad, alcance estricto Departamento → Área (`ejecutivo` limitado a su departamento, `empleado` limitado a su área) y privacidad de agenda del lado nativo Rust antes de emitir permisos a Angular. |
| **Guard & Aislamiento UI (`permissionGuard` + `AreaWorkspaceComponent`)** | `permission.guard.ts`, `politica-acceso.util.ts`, `navegacion-areas.model.ts` | Restringe rutas `/dashboard/area/:departamentoId/:areaId` y `/dashboard` (`soloTransversal`), redirigiendo automáticamente tras el login al área dedicada de cada rol sin exponer métricas ni módulos de otros departamentos. |
| **rand + Puente Local (`127.0.0.1`)** | Sincronización local con Extensión Chrome (`WolfTeI Store Scraper`) | Token CSPRNG persistido de 128 bits validado en tiempo constante (`X-WolfTeI-Token`), bloqueo de orígenes web externos (solo `chrome-extension://`) y tope de carga de 128 KB para telemetría multi-sección. |
| **Angular Material** | Componentes de Interfaz de Usuario | Validaciones de formulario reactivas y accesibles que impiden el envío de datos con formatos maliciosos o inconsistentes. |
| **Web Crypto API (SubtleCrypto)** | Criptografía nativa del navegador (CSPRNG) | Generación de identificadores de propuestas (`wlf-XXXXXX`), encuestas (`srv-XXXXXX`) y UIDs de eventos iCal (`crypto.randomUUID()`) con entropía segura. |

---

## 2. Mapa de Seguridad y Acceso a Datos (Firestore & Auth)

Con la migración directa a Firebase, el control de acceso se rige por las políticas declarativas de `firestore.rules`:

| Recurso / Colección | Nivel de Seguridad | Mecanismo de Control | Servicio Responsable |
| :--- | :--- | :--- | :--- |
| **Firebase Auth** | Público / Controlado | `signInWithEmailAndPassword`, `signOut`, `onIdTokenChanged` (sin SDK Firestore en Angular) | `AuthService` / `commands/sesion.rs` |
| `/clients/{id}` | **Privado** | Gestionado desde Rust (`commands/clientes.rs`) con verificación RBAC previa (`clientes:gestionar`) y soporte con IDs CSPRNG. | `commands/clientes.rs` / `ClientesService` |
| `/projects/{id}` | **Privado** / Mixto | Gestionado desde Rust (`commands/proyectos*.rs`) con validación de permisos (`proyectos:ver`/`gestionar`); encuesta pública restringida por `reviewToken` CSPRNG (`srv-*`). | `commands/proyectos.rs` / `ProyectosService` |
| `/project_sprints/{id}` y `/project_tasks/{id}` | **Privado** | Ciclos de Sprint, Backlog y tableros por área (`analisis`, `programacion_qa`, `implementacion`, `soporte`) con validación jerárquica y máquina de estados en Rust (`core/desarrollo_core.rs`). | `commands/desarrollo*.rs` / `DesarrolloService` |
| `/payments/{id}` | **Privado** | Gestionado desde Rust (`commands/finanzas.rs`) con recibos CSPRNG (`REC-*`), validación RBAC y conciliación automática de proyectos. | `commands/finanzas.rs` / `PagosService` |
| `/proposals/{id}` | **Privado** / Mixto | Gestionado desde Rust (`commands/comercial.rs`) con tokens CSPRNG (`wlf-*`) y control `propuestas:gestionar`. Aceptación pública restringida por `firestore.rules`. | `commands/comercial.rs` / `PropuestasService` |
| `/technical_proposals/{id}` | **Privado** / Mixto | Gestionado desde Rust (`commands/informes.rs`) con tokens CSPRNG (`inf-*`) y control `informes:gestionar`. | `commands/informes.rs` / `InformesTecnicosService` |
| `/showcase/{id}` | **Público (Lectura)** / **Privado (Escritura)** | Sincronizado exclusivamente desde Rust (`proyectos_ciclo.rs`) solo con reseñas aprobadas sin PII; lectura pública abierta en portal web. | `commands/proyectos*.rs` / `ProyectosService` |
| `/contacto/{id}` | **Público (Escritura)** / **Privado (Lectura)** | Lectura y eliminación delegadas a Rust (`commands/contacto.rs`) con permiso `mensajes:ver`; creación pública validada en `firestore.rules`. | `commands/contacto.rs` / `ContactoService` |
| `/settings/fiscal` y `/settings/global` | **Privado** / Mixto | Gestionados desde Rust (`commands/fiscal.rs`, `commands/tiendas.rs`) con restricción de escritura a Dirección/Finanzas/Comercial según corresponda. | `commands/fiscal.rs` / `FiscalService` / `SettingsService` |
| `/apps_stores/{id}` | **Privado** | CRUD y métricas gestionados desde Rust (`commands/tiendas.rs`, `extension_bridge.rs`, `store_metadata.rs`) con control `apps_stores:gestionar`. | `commands/tiendas.rs` / `AppsStoresService` |
| `/expenses/{id}` | **Privado (SoD RRHH → Tesorería → Contabilidad)** | Egresos OPEX, compras CAPEX, órdenes de sueldo (`sueldo_honorario`) y retiros de capital (`retiro_capital`) validados en Rust (`commands/finanzas.rs`, `commands/finanzas_liquidaciones.rs`): `confirmar_pago_egreso_backend` exige Tesorería `ADM` o rol transversal para acreditar salidas (SoD). | `commands/finanzas*.rs` / `GastosService` |
| `/calendar_events/{id}` | **Privado / Segmentado** | Gestionado por comandos Tauri en Rust (`commands::agenda`) + validación en `firestore.rules`. Aislamiento estricto: `personal` exclusivo de `creadoPorUid == request.auth.uid`, `proyecto`/`area` para operadores y `global` restringido a `admin`/`director`. | `commands/agenda.rs` / `CalendarioService` |
| `/calendar_holidays/{anio}` | **Privado** | Caché anual gestionado desde Rust (`obtener_feriados_calendario`) vía Firestore REST con token Bearer verificado. | `commands/agenda.rs` / `calendar_holidays.rs` |
| `/usuarios/{id}` | **Privado (Lectura)** / **Controlado (Admin/Director)** | Lectura autenticada; altas y cambios mediante `commands/organizacion.rs` (`Identity Toolkit` + `firestore.rules` validando `tieneRolSuperior()`, sin permitir escalada a `admin` por no-admins). | `commands/organizacion.rs` / `OrganizacionService` |
| `/departamentos/{id}` y `/areas/{id}` | **Privado (Lectura)** / **Superior (Escritura)** | Catálogo jerárquico de WolfTeI editable únicamente por `admin` / `director` (`tieneRolSuperior()`). | `commands/organizacion.rs` / `OrganizacionService` |
| `/legal_templates/{id}` y `/legal_records/{id}` | **Privado (RBAC Legales)** / Lectura controlada | Plantillas vigentes y evidencia de firmas presenciales/web gestionadas desde Rust (`commands/legales.rs`); lectura pública en `legal_templates` acotada exclusivamente a `codigo == 'CONTRATO_MARCO' && vigente == true` sin exponer documentos internos/laborales ni montos. | `commands/legales.rs` / `LegalesService` |
| `/estimate_requests/{id}` | **Privado (Ventas / Arquitectura)** | Relevamientos de necesidades y estimaciones técnicas automáticas gestionados desde Rust (`commands/flujo.rs`) con validación de descuentos (0-50%) y exclusiones de terceros. | `commands/flujo.rs` / `FlujoService` |
| `/sales_blacklist/{id}` y `/proposal_templates/{id}` | **Privado (Arquitectura / Ventas)** | Catálogos editables de reglas de Blacklist ("no realizables"), costos de terceros y plantillas rápidas de propuestas pre-cotizadas gestionados desde Rust (`commands/flujo_config.rs`). | `commands/flujo_config.rs` / `FlujoService` |

---

## 3. Estrategia de Sanitización y Validación

1. **Prevención contra SQL / NoSQL Injection (OWASP A03):**
   * Al utilizar los métodos tipados de Firestore (`doc`, `getDoc`, `query`, `where`), no existen concatenaciones de strings para consultas. Los parámetros son tratados de forma estricta como literales de búsqueda dentro del motor de base de datos.
2. **Prevención de Cross-Site Scripting (XSS - OWASP A03):**
   * Todas las interpolaciones en plantillas de Angular (`{{}}`) y bindings de propiedades (`[value]`, `[disabled]`) sanitizan el contenido contra código ejecutable HTML/JS.
   * Los formularios reactivos de Angular (`ReactiveFormsModule`) validan tipos, obligatoriedad y longitudes mínimas en el cliente.
3. **Manejo Seguro de Identificadores y Tokens (OWASP A02):**
   * Ningún token sensible se genera mediante `Math.random()`. Se utiliza exclusivamente `crypto.getRandomValues()` de la Web Crypto API.
4. **Transporte Seguro (ISO 27001 - Control 8.24):**
   * Toda la comunicación entre la aplicación Tauri / Angular y los servidores de Google Firebase se transmite cifrada mediante TLS 1.3 forzado.
5. **Gestión de Secretos y Configuración de Entorno (OWASP A02 / ISO 27002 Control 8.24):**
   * Exclusión estricta de variables de entorno y llaves de acceso (`src/environments/environment*.ts`) del sistema de control de versiones Git mediante `.gitignore`.
   * Provisión de plantilla sanitizada `environment.example.ts` para despliegues y entornos de desarrollo sin exposición de credenciales operativas.

---

## 4. Matriz de Prevención de Vulnerabilidades (OWASP Top 10)

| Vulnerabilidad | Tipo de Ataque Prevenido | Medida Implementada |
| :--- | :--- | :--- |
| **A01: Broken Access Control** | Lectura o manipulación no autorizada de cotizaciones, clientes, agenda personal y rutas protegidas | Denegación por defecto en `firestore.rules`, aislamiento de eventos `personal` por `creadoPorUid`, bloqueo server-side de avisos `global` solo a `admin`/`director`, matriz de permisos granular (`PermisoSistema`), jerarquía por Departamento/Área y `permissionGuard` en rutas Angular. |
| **A02: Cryptographic Failures / Secrets Exposure** | Exposición de credenciales de infraestructura o API Keys en repositorios | Exclusión de archivos `environment*.ts` del control de versiones (`.gitignore`), segregación de llaves y uso de CSPRNG (`crypto.getRandomValues()`). |
| **A03: Injection** | Inyecciones en formularios, JSON externo o parámetros de consulta | SDK de Firestore con parámetros fuertemente tipados, parseo estricto en Angular y sanitizador recursivo `sanitizarMetricasDetalladas` (bloqueo de `__proto__`/`constructor`/`prototype`, límite de profundidad, filas y longitudes de texto). |
| **A04: Insecure Design & Minimum Privilege** | Elevación indebida de privilegios en el sistema operativo host (Windows) | Los comandos nativos de inicio con Windows (`set_autostart`) operan exclusivamente en `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`, sin requerir permisos elevados de administrador (UAC) ni modificar áreas globales del sistema (`HKLM`). |
| **A07: Identification and Authentication Failures** | Conflicto o secuestro de sesiones en entornos multi-máquina | Persistencia de tokens de sesión independiente por dispositivo mediante `localStorage` y Firebase Auth, garantizando auto-login seguro y concurrente sin invalidación cruzada de credenciales. |
| **A07: Identification and Authentication Failures** | Fuerza bruta o robo de credenciales | Autenticación gestionada por Firebase Auth con bloqueo ante intentos repetidos y rotación periódica de tokens JWT. |
| **A08: Software and Data Integrity Failures** | Adulteración de firmas o contratos en local | Empaquetado estático y compilado de la firma oficial (`firma-oficial.ts`) y validación estricta en base de datos. |
| **A10: Server-Side Request Forgery (SSRF)** | Peticiones HTTP desde el backend Rust a redes internas o hosts arbitrarios | Validación estricta de esquema `https://` y whitelist exclusiva de dominios de tiendas oficiales en `fetch_store_metadata`. |
| **CSRF / Acceso Local no Autorizado** | Inyección desde pestañas web hacia el puerto local de sincronización | Receptor ligado exclusivamente a `127.0.0.1`, validación de origen `chrome-extension://` y autenticación obligatoria mediante token CSPRNG (`X-WolfTeI-Token`). |
