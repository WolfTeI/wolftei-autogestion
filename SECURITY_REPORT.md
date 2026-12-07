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
| **reqwest + url + regex (Rust)** | Extractor de metadatos (`fetch_store_metadata`) y feriados (`fetch_feriados_ar`) | Cliente HTTPS TLS 1.3 con timeout estricto y lista blanca anti-SSRF exclusiva para `play.google.com`, `apps.microsoft.com`, `www.microsoft.com`, `api.argentinadatos.com` y `date.nager.at` (OWASP A10). |
| **rand + Puente Local (`127.0.0.1`)** | Sincronización local con Extensión Chrome (`WolfTeI Store Scraper`) | Token CSPRNG persistido de 128 bits validado en tiempo constante (`X-WolfTeI-Token`), bloqueo de orígenes web externos (solo `chrome-extension://`) y tope de carga de 128 KB para telemetría multi-sección. |
| **Angular Material** | Componentes de Interfaz de Usuario | Validaciones de formulario reactivas y accesibles que impiden el envío de datos con formatos maliciosos o inconsistentes. |
| **Web Crypto API (SubtleCrypto)** | Criptografía nativa del navegador (CSPRNG) | Generación de identificadores de propuestas (`wlf-XXXXXX`), encuestas (`srv-XXXXXX`) y UIDs de eventos iCal (`crypto.randomUUID()`) con entropía segura. |

---

## 2. Mapa de Seguridad y Acceso a Datos (Firestore & Auth)

Con la migración directa a Firebase, el control de acceso se rige por las políticas declarativas de `firestore.rules`:

| Recurso / Colección | Nivel de Seguridad | Mecanismo de Control | Servicio Responsable |
| :--- | :--- | :--- | :--- |
| **Firebase Auth** | Público / Controlado | `signInWithEmailAndPassword`, `signOut` | `AuthService` |
| `/clients/{id}` | **Privado** | Requiere sesión activa (`request.auth != null`) | `ClientesService` |
| `/projects/{id}` | **Privado** / Mixto | Lectura privada o mediante token de encuesta (`reviewToken`) | `ProyectosService` |
| `/payments/{id}` | **Privado** | Requiere sesión activa (`request.auth != null`) | `PagosService` |
| `/proposals/{id}` | **Privado** / Mixto | Creación/Edición requiere `request.auth != null`. Lectura pública por `token`. Aceptación legal de clientes restringida a campos de firma. | `PropuestasService` |
| `/technical_proposals/{id}` | **Privado** / Mixto | Creación/Edición/Eliminación requiere `request.auth != null`. Lectura pública restringida por `token` seguro CSPRNG (`inf-XXXXXX`). | `InformesTecnicosService` |
| `/showcase/{id}` | **Público (Lectura)** / **Privado (Escritura)** | Lectura pública abierta (`allow read: if true;`) para logos y reseñas aprobadas sin datos PII; sincronización y escritura exclusiva para operadores (`request.auth != null`). | `ProyectosService` / `ShowcaseService` |
| `/contacto/{id}` | **Público (Escritura)** / **Privado (Lectura)** | Creación abierta con validación de tipo de datos; lectura y borrado restringidos a `request.auth != null`. | `ContactoService` |
| `/settings/fiscal` | **Privado** | Lectura y escritura restringida a operadores (`request.auth != null`), protegiendo CUIT y CBU (solo `/settings/global` es público). | `FiscalService` |
| `/apps_stores/{id}` | **Privado** | Lectura y escritura exclusiva para operadores (`request.auth != null`). | `AppsStoresService` |
| `/expenses/{id}` | **Privado** | Lectura y escritura exclusiva para operadores (`request.auth != null`). | `GastosService` |
| `/calendar_events/{id}` | **Privado** | Agenda interna de WolfTeI exclusiva para operadores (`request.auth != null`). | `CalendarioService` |
| `/calendar_holidays/{anio}` | **Privado** | Caché propio por año de feriados oficiales AR (`request.auth != null`). | `CalendarioService` |
| `/usuarios/{id}` | **Privado (Lectura)** / **Denegado (Escritura)** | Lista blanca de operadores autorizados (RBAC). Lectura para verificación de identidad (`request.auth != null`), escritura bloqueada (`false`). | `AuthService` / Firebase Rules |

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
| **A01: Broken Access Control** | Lectura o manipulación no autorizada de cotizaciones, clientes y proyectos | Matriz de permisos en `firestore.rules` con denegación por defecto (`allow read, write: if false;`) y verificación de identidad `request.auth != null`. |
| **A02: Cryptographic Failures / Secrets Exposure** | Exposición de credenciales de infraestructura o API Keys en repositorios | Exclusión de archivos `environment*.ts` del control de versiones (`.gitignore`), segregación de llaves y uso de CSPRNG (`crypto.getRandomValues()`). |
| **A03: Injection** | Inyecciones en formularios, JSON externo o parámetros de consulta | SDK de Firestore con parámetros fuertemente tipados, parseo estricto en Angular y sanitizador recursivo `sanitizarMetricasDetalladas` (bloqueo de `__proto__`/`constructor`/`prototype`, límite de profundidad, filas y longitudes de texto). |
| **A04: Insecure Design & Minimum Privilege** | Elevación indebida de privilegios en el sistema operativo host (Windows) | Los comandos nativos de inicio con Windows (`set_autostart`) operan exclusivamente en `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`, sin requerir permisos elevados de administrador (UAC) ni modificar áreas globales del sistema (`HKLM`). |
| **A07: Identification and Authentication Failures** | Conflicto o secuestro de sesiones en entornos multi-máquina | Persistencia de tokens de sesión independiente por dispositivo mediante `localStorage` y Firebase Auth, garantizando auto-login seguro y concurrente sin invalidación cruzada de credenciales. |
| **A07: Identification and Authentication Failures** | Fuerza bruta o robo de credenciales | Autenticación gestionada por Firebase Auth con bloqueo ante intentos repetidos y rotación periódica de tokens JWT. |
| **A08: Software and Data Integrity Failures** | Adulteración de firmas o contratos en local | Empaquetado estático y compilado de la firma oficial (`firma-oficial.ts`) y validación estricta en base de datos. |
| **A10: Server-Side Request Forgery (SSRF)** | Peticiones HTTP desde el backend Rust a redes internas o hosts arbitrarios | Validación estricta de esquema `https://` y whitelist exclusiva de dominios de tiendas oficiales en `fetch_store_metadata`. |
| **CSRF / Acceso Local no Autorizado** | Inyección desde pestañas web hacia el puerto local de sincronización | Receptor ligado exclusivamente a `127.0.0.1`, validación de origen `chrome-extension://` y autenticación obligatoria mediante token CSPRNG (`X-WolfTeI-Token`). |
