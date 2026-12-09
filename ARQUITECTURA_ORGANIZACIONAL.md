# 🐺 WolfTeI — Arquitectura Organizacional, Flujos ERP & Modelo de Roles

Este documento define la **estructura física real de WolfTeI como empresa de software** y su **traducción exacta al sistema WolfTeI Autogestión** (roles, departamentos, áreas, candados operativos y agenda). Sirve como plano rector antes de ejecutar la reesquematización modular del código.

> [!IMPORTANT]
> **Principio Rector:** Los cuellos de botella en una PyME tecnológica nacen cuando **los bordes entre oficinas están borrosos**. Esta estructura convierte la operación informal en una línea de postas clara donde cada área sabe qué recibe, qué valida y qué comprobante entrega al área siguiente.

---

## 📑 Índice
1. [Los 6 Errores Operativos que Bloquea esta Estructura](#1-los-6-errores-operativos-que-bloquea-esta-estructura)
2. [Organigrama Real de WolfTeI (En Español Claro)](#2-organigrama-real-de-wolftei-en-español-claro)
3. [Flujo Interno de Cada Área (Entradas, Proceso y Salidas)](#3-flujo-interno-de-cada-área-entradas-proceso-y-salidas)
   - [3.1 Detalle Operativo de Áreas por Departamento](#31-detalle-operativo-de-áreas-por-departamento)
   - [3.2 Desarrollo y Soporte: Backlog, Sprints y Tableros por Área (Estilo Jira)](#32-desarrollo-y-soporte-backlog-sprints-y-tableros-por-área-estilo-jira)
4. [El Rol Transversal de Legales (4 Puntos de Control)](#4-el-rol-transversal-de-legales-4-puntos-de-control)
5. [Circuito Operativo Completo & Aduana de Cambios](#5-circuito-operativo-completo--aduana-de-cambios)
6. [Tiempos Reales y Semáforo Comercial](#6-tiempos-reales-y-semáforo-comercial)
7. [Traducción al Sistema: Roles, Departamentos, Permisos y Calendario](#7-traducción-al-sistema-roles-departamentos-permisos-y-calendario)
8. [Hoja de Ruta de Implementación Técnica](#8-hoja-de-ruta-de-implementación-técnica)

---

## 1. Los 6 Errores Operativos que Bloquea esta Estructura

| Error Común en la Calle | Consecuencia / Cuello de Botella | Cómo lo Bloquea WolfTeI |
| :--- | :--- | :--- |
| **1. El "Sí fácil" de Ventas** | Comercial promete plazos imposibles, funciones fuera de estándar o descuentos que dan pérdida; Ingeniería termina apagando incendios. | **Orden de Trabajo / Presupuesto validado:** Ventas cotiza solo con catálogo y reglas pre-aprobadas; desarrollos a medida requieren validación previa de Análisis/Arquitectura y límites de Dirección. |
| **2. El "Trabajo invisible"** | Se entrega un sistema o avance y nadie avisa a Administración para cobrar; pasan semanas sin facturar. | **Regla de cierre con comprobante:** Ningún hito o proyecto se da por cerrado en Desarrollo/Implementación sin **Acta de Conformidad firmada**, que dispara la cobranza del saldo en Finanzas. |
| **3. Mezclar cajas** | Ingresa una seña y se usa para gastos sin registrar; ceguera financiera sobre qué proyecto deja margen real. | **Administración como aduana cerrada:** Todo ingreso (seña/hito/abono) y todo egreso (servidores/licencias/insumos) queda imputado a un proyecto o departamento concreto. |
| **4. Capacidad fantasma** | Se venden proyectos asumiendo disponibilidad técnica que ya está comprometida con otro cliente o mantenimiento. | **Control real de carga:** Comercial consulta capacidad disponible antes de prometer fechas; Soporte separa bugs de garantía vs. mejoras nuevas. |
| **5. Dueño como cuello de botella** | Todo descuento, gasto mínimo o excepción frena la empresa hasta que el dueño responde. | **Delegación por reglas y umbrales:** Dirección fija topes claros de autorización por escritorio (ej. semáforo comercial y topes de descuento); solo sube lo excepcional. |
| **6. Amnesia histórica** | Acuerdos de palabra, accesos o precios especiales quedan en chats personales y se pierden si alguien falta. | **Trazabilidad por Expediente Único:** Todo presupuesto, contrato, cita, hito, credencial cifrada y reclamo vive en el legajo compartido del Cliente/Proyecto dentro del sistema. |

---

## 2. Organigrama Real de WolfTeI (En Español Claro)

La jerarquía combina **líneas verticales de autoridad** (Dirección hacia las 4 gerencias de línea, con Legales como staff asesor al costado) y **flechas horizontales de flujo de valor** (`Comercial → Desarrollo y Soporte → Administración y Finanzas`).

```mermaid
flowchart TD
    DIR["Nivel 1: Dirección (El Timón)"]
    LEG["Staff Asesor Transversal: Legales"]

    COM["Depto. 1: Comercial"]
    DES["Depto. 2: Desarrollo y Soporte"]
    ADM["Depto. 3: Administración y Finanzas"]
    RRHH["Depto. 4: Recursos Humanos"]

    DIR --> COM
    DIR --> DES
    DIR --> ADM
    DIR --> RRHH
    DIR -.- LEG

    COM_MKT["Área: Marketing / Difusión"]
    COM_VTA["Área: Ventas y Presupuestos"]
    COM --> COM_MKT
    COM --> COM_VTA

    DES_ARQ["Área: Análisis y Arquitectura"]
    DES_DEV["Área: Programación y Pruebas (QA)"]
    DES_IMP["Área: Implementación y Soporte Técnico"]
    DES --> DES_ARQ
    DES --> DES_DEV
    DES --> DES_IMP

    ADM_FAC["Área: Facturación y Cobranzas"]
    ADM_PAG["Área: Pagos y Compras"]
    ADM_CON["Área: Contabilidad e Impuestos"]
    ADM --> ADM_FAC
    ADM --> ADM_PAG
    ADM --> ADM_CON

    RH_SEL["Área: Selección e Ingresos"]
    RH_LIQ["Área: Liquidación y Asistencia"]
    RH_CAP["Área: Capacitación"]
    RRHH --> RH_SEL
    RRHH --> RH_LIQ
    RRHH --> RH_CAP
```

### Flujo Horizontal de Valor y Auditoría

```mermaid
flowchart LR
    COM["Comercial"] -->|"Contrato Firmado + Alcance"| DES["Desarrollo y Soporte"]
    DES -->|"Acta de Conformidad"| ADM["Administración y Finanzas"]
    COM -.->|"Anticipo / Condiciones"| ADM
    ADM -.->|"Luz Verde Pago Acreditado"| DES
    RRHH["Recursos Humanos"] -.->|"Personal y Capacitación"| DES
    RRHH -.->|"Personal y Liquidación"| ADM
    LEG["Legales (Staff)"] -.->|"Contratos, Garantías y Compliance"| COM
    LEG -.->|"Términos y Custodia de Datos"| DES
```

---

## 3. Flujo Interno de Cada Área (Entradas, Proceso y Salidas)

| Departamento | Qué Recibe | Qué Hace | Qué Entrega |
| :--- | :--- | :--- | :--- |
| **Dirección** | Reportes de ventas, estado de caja real, desvíos técnicos, alertas legales y novedades de personal. | Define estrategia (desarrollo a medida vs. productos propios SaaS), tarifas hora, márgenes mínimos, stack estándar y límites de delegación. | Directivas, objetivos, reglas de semáforo/descuentos y aprobación de excepciones. |
| **Legales (Staff)** | Consultas de contratos especiales desde Ventas, incidentes/reclamos desde Desarrollo, altas desde RRHH y requisitos fiscales desde Admin. | Redacta contratos marco, NDAs, cláusulas de propiedad intelectual, términos de privacidad y actas de garantía. | Contratos blindados, dictámenes de riesgo y protocolos obligatorios. |
| **Comercial** | Objetivos y reglas de Dirección, disponibilidad de entrega de Desarrollo y tarifas/impuestos de Administración. | *Marketing* atrae consultas; *Ventas* releva la necesidad, arma presupuesto con contrato marco y negocia el cierre. | **Pedido / Contrato Firmado** hacia Desarrollo y hacia Administración para cobrar el anticipo. |
| **Desarrollo y Soporte** | Alcance cerrado y orden habilitada (con anticipo acreditado desde Administración). | *Análisis* baja requerimientos y BD; *Programación y QA* construyen y testean por sprints; *Implementación/Soporte* despliega (VPS / tiendas) y atiende tickets separando bugs de mejoras nuevas. | Sistema funcionando + **Acta de Conformidad firmada** hacia Administración (y deriva mejoras extra de vuelta a Ventas). |
| **Administración y Finanzas** | Contratos firmados desde Comercial, Actas conformadas desde Desarrollo, pedidos de compras/servidores y novedades de RRHH. | Emite facturas/recibos, gestiona cobranza de hitos y abonos mensuales, paga proveedores/sueldos y controla flujo de caja real por proyecto. | Confirmación de pago (**Luz Verde** de arranque), recibos oficiales y tablero financiero a Dirección. |
| **Recursos Humanos** | Pedidos de cobertura aprobados por Dirección, registro de asistencia/horas y desempeño. | Selecciona perfiles, realiza inducción técnica y legal (cesión de código y confidencialidad), gestiona licencias/capacitación y arma novedades de liquidación. | Personal listo para operar en cada área + planilla de haberes hacia Administración. |

### 3.1 Detalle Operativo de Áreas por Departamento

| Departamento | Área | Qué gestiona en el día a día | Módulos actuales / futuros |
| :--- | :--- | :--- | :--- |
| **Comercial** | **Marketing y Difusión** | Campañas, vidriera web pública, casos de éxito, captación de consultas y métricas de difusión. | `Mensajes`, Vitrina pública (`showcase`) |
| **Comercial** | **Ventas y Presupuestos** | Relevamiento inicial, Informes Técnicos comerciales, armado y envío de Presupuestos, seguimiento y cierre. | `Clientes`, `Informes Técnicos`, `Presupuestos` |
| **Administración y Finanzas** | **Facturación y Cobranzas** | Cobro de anticipos, facturación por hitos entregados, Cuenta Corriente de clientes, abonos mensuales y recibos oficiales. | `Finanzas` (Ingresos / Cobranzas), Recibos PDF |
| **Administración y Finanzas** | **Pagos y Compras** | Egresos operativos (VPS, dominios, licencias de software, cuentas de tiendas), pagos a proveedores y haberes. | `Finanzas` (Egresos / Gastos) |
| **Administración y Finanzas** | **Contabilidad e Impuestos** | Balance real (ganancia neta por proyecto/área), márgenes, configuración fiscal (`CUIT/CBU`) y reportes impositivos. | `Finanzas` (Balance P&L), Config. Fiscal |
| **Desarrollo y Soporte** | **Análisis y Arquitectura** | Diseño de solución, relevamiento técnico profundo, base de datos, estimación de horas y descomposición en tareas (*Backlog*). | Pre-Sprint dentro de `Proyectos` |
| **Desarrollo y Soporte** | **Programación y Pruebas (QA)** | Ejecución por **Sprints** (código, revisión, testing de QA, corrección de bugs y validación de seguridad). | Tablero Jira/Sprints dentro de `Proyectos` |
| **Desarrollo y Soporte** | **Implementación y Soporte Técnico** | Despliegue en VPS/web, publicación y métricas en **Apps & Tiendas**, Actas de Conformidad y Mesa de Tickets post-venta. | `Proyectos` (Entregas), `Apps & Tiendas`, Bóveda AES-256 |
| **Recursos Humanos** | **Selección e Ingresos** | Búsqueda de perfiles, alta de cuentas de usuario y asignación a Departamento/Área (*Onboarding*). | Gestión de Organización y Usuarios |
| **Recursos Humanos** | **Liquidación y Asistencia** | Registro horario/capacidad por proyecto, licencias, vacaciones y novedades para liquidación. | Legajos y Capacidad *(Fase futura)* |
| **Recursos Humanos** | **Capacitación** | Documentación interna (SOPs), estándares de ingeniería y seguimiento de formación. | Base de conocimiento interna *(Fase futura)* |
| **Legales (Staff)** | **Contratos y Alcance** | Plantillas marco, emisión de Contratos/NDAs, cláusulas de Propiedad Intelectual y anexos por cambio de alcance. | Generador Legal PDF / `Legales` |
| **Legales (Staff)** | **Garantías y Compliance** | Actas de Conformidad, términos y privacidad, auditoría OWASP/datos sensibles. | `SECURITY_REPORT.md` / Actas PDF |

---

### 3.2 Desarrollo y Soporte: Backlog, Sprints y Tableros por Área (Estilo Jira)

El tablero macro actual de **Gestión de Proyectos** (`Esperando Pago | En Desarrollo | QA / Testing | Entregado` + `Suites & Versiones`) funciona como la **vista gerencial del ciclo de vida del proyecto completo**. Por debajo, cada área de **Desarrollo y Soporte** trabaja con un tablero operativo granular estilo Jira para saber **exactamente qué falta implementar** y en qué etapa técnica está cada tarea:

#### A. Estructura Ágil de Pendientes (Backlog → Sprint → Tablero)
- **Backlog del Proyecto (Pila de Pendientes):** Lista priorizada de *todo lo que falta construir o corregir* (funcionalidades nuevas del alcance, mejoras técnicas, bugs o anexos aprobados). Lo que todavía no empezás descansa acá ordenado por prioridad (`Alta / Media / Baja`).
- **Sprint (Ciclo Corto, ej. 1 o 2 semanas):** Subconjunto cerrado del Backlog que se toma para construir ahora. Tiene fecha de inicio/fin (reflejada en el **Calendario**) y alimenta el tablero activo.
- **Ítems / Tickets:** Cada tarjeta atómica clasificada por tipo (`Funcionalidad`, `Bug`, `Tarea Técnica`, `Cambio de Alcance`) con responsable asignado, estimación de horas y estado.

#### B. Tablero y Estados por Cada Área de Desarrollo

| Área de Desarrollo | Flujo de Estados (Columnas del Tablero) | Quién mueve qué y Regla de Pase |
| :--- | :--- | :--- |
| **1. Análisis y Arquitectura** | `Por Analizar` → `Relevando con Cliente` → `Diseñando Arquitectura / BD` → `Listo para Sprint` | Analista desglosa los requerimientos del presupuesto aprobado en tarjetas claras del **Backlog** *(si detecta un pedido fuera de contrato, lo desvía a Comercial como Anexo)*. |
| **2. Programación y Pruebas (QA)** | `Por Hacer (Sprint)` → `En Programación` → `En Revisión` → `En Pruebas (QA)` → `Bloqueado` → `Aprobado QA` | Los desarrolladores toman tareas del Sprint. **Ninguna tarea pasa a `Aprobado QA` si falla testing o seguridad:** vuelve a `En Programación` con el reporte del bug. |
| **3. Implementación y Soporte (Despliegue)** | `Listo para Desplegar` → `En Staging / Tienda` → `En Producción` → `Acta Firmada / Entregado` | Implementación sube a VPS o Play Store / Microsoft Store. La firma del **Acta de Conformidad** dispara el cierre de entrega hacia Facturación. |
| **4. Soporte Post-Venta (Tickets)** | `Nuevo (Triage)` → `En Diagnóstico` → `Bug en Garantía` *(va a Programación)* ó `Mejora Nueva` *(va a Comercial)* → `Resuelto` | Separa de raíz errores cubiertos por garantía vs. requerimientos nuevos cotizables, evitando trabajar gratis sin registro. |

---

## 4. El Rol Transversal de Legales (4 Puntos de Control)

Legales **no es un área operativa de producción**, sino un órgano asesor directo de Dirección que coloca candados en 4 momentos críticos:
1. **En la puerta de Ventas:** Contratos marco, límites de *Scope Creep*, suspensión ante mora y propiedad intelectual (código fuente vs. licencia de uso sobre núcleo reutilizable).
2. **En la entrega de Operaciones:** Actas de Conformidad y alcance exacto de garantías (qué cubre WolfTeI vs. intervención externa del cliente).
3. **En la custodia de datos:** Términos y Condiciones, políticas de privacidad, NDAs y cumplimiento para sistemas con datos sensibles.
4. **En Recursos Humanos:** Contratos laborales/colaboración con propiedad del código interno y confidencialidad de repositorios y clientes.

---

## 5. Circuito Operativo Completo & Aduana de Cambios

### A. Camino Feliz (11 Pasos)
1. **Marketing** hace campaña → entra un posible cliente.
2. **Ventas** releva la necesidad y arma el borrador de presupuesto.
3. **Filtro interno (antes de enviar):** **Análisis/Arquitectura** valida horas/viabilidad y **Administración** valida márgenes/números (según semáforo).
4. **Ventas** envía la propuesta → **Cliente acepta**.
5. **Legales / Ventas** emiten el contrato (alcance cerrado) → **Cliente firma**.
6. **Administración** gestiona y confirma el cobro del anticipo → **Luz Verde**.
7. **Análisis y Arquitectura** bajan requerimientos detallados y arquitectura.
8. **Programación y QA** construyen y prueban el software por hitos.
9. **Implementación** despliega el sistema → **Cliente firma Acta de Conformidad**.
10. **Administración** factura y cobra el saldo final (y activa abono mensual si aplica).
11. **Soporte Técnico** asume el mantenimiento diario.

### B. El Desvío por Cambio de Alcance (La Aduana contra *Scope Creep*)
Si estando en **Paso 8 (Programación y QA)** el cliente pide un agregado fuera del contrato:
1. **Freno en Programación:** El desarrollador no promete ni agrega nada directo; lo deriva a **Análisis y Arquitectura**.
2. **Clasificación:**
   - *Caso A (estaba en contrato o error nuestro de interpretación):* Entra sin cargo asumiendo el error interno.
   - *Caso B (funcionalidad nueva no pactada):* Se frena el ingreso a programación y pasa a **Anexo / Orden de Cambio**.
3. **Cotización del Adicional:** Arquitectura estima horas y corrimiento de fecha; Ventas cotiza al cliente.
4. **Decisión del cliente:**
   - Si aprueba y Administración confirma pago/anexo → entra a cola de desarrollo (idealmente Fase 2 para no frenar la entrega principal).
   - Si desiste → se archiva como idea futura sin conflicto y continúa el contrato original intacto.

---

## 6. Tiempos Reales y Semáforo Comercial

Para que la previa comercial no vuelva lenta a la empresa, los presupuestos trabajan con **3 velocidades**:

| Nivel de Semáforo | Qué entra acá | Quién interviene | Tiempo Objetivo |
| :--- | :--- | :--- | :--- |
| 🟢 **Luz Verde** | Producto estándar/enlatado o módulo ya probado, con contrato modelo y precio de lista. | Solo **Ventas** (reglas pre-aprobadas). | **En 24 hs** |
| 🟡 **Luz Amarilla** | Desarrollo a medida mediano con tarifas y contrato estándar. | **Ventas + Arquitectura** (Mesa rápida para estimar horas). | **En 48 hs** |
| 🔴 **Luz Roja** | Proyectos grandes, integraciones externas complejas o pedidos especiales de contrato/pagos. | **Ventas + Arquitectura + Administración + Legales** (+ Dirección si supera umbrales). | **4 a 5 días hábiles** |

*(Referencia dentro de Desarrollo: regla orientativa **20% Análisis y Arquitectura · 60% Programación y QA · 20% Implementación, Migración y Capacitación**).*

---

## 7. Traducción al Sistema: Roles, Departamentos, Permisos y Calendario

Para trasladar este organigrama físico a **WolfTeI Autogestión** sin acoplar condicionales rígidos por toda la UI, la arquitectura técnica combina **Rol Base + Matriz de Capacidades (`PermisoSistema`) + Alcance Organizacional (`departamentoId` / `areaId`)**:

### Grafo de Jerarquías de Autoridad, Roles y Alcance

```mermaid
flowchart TD
    ADM_SYS["Rol: admin (Cuenta Técnica WolfTeI) · Alta de usuarios, sistema y reglas"]
    DIR_GEN["Rol: director (Dirección General) · Visibilidad total, finanzas, excepciones y agenda propia"]
    STAFF_LEG["Staff Asesor: Legales · Auditoría transversal, contratos y compliance"]

    ADM_SYS -.->|"Provisiona y configura"| DIR_GEN
    DIR_GEN -.-|"Asesoría directa y candados"| STAFF_LEG

    EJ_COM["Rol: ejecutivo · Depto. Comercial"]
    EJ_DES["Rol: ejecutivo · Depto. Desarrollo y Soporte"]
    EJ_ADM["Rol: ejecutivo · Depto. Administración y Finanzas"]
    EJ_RRHH["Rol: ejecutivo · Depto. Recursos Humanos"]

    DIR_GEN -->|"Delega reglas y límites"| EJ_COM
    DIR_GEN -->|"Delega reglas y límites"| EJ_DES
    DIR_GEN -->|"Delega reglas y límites"| EJ_ADM
    DIR_GEN -->|"Delega reglas y límites"| EJ_RRHH

    EMP_COM["Rol: empleado · Marketing y Ventas"]
    EMP_DES["Rol: empleado · Arq, Programación/QA y Soporte"]
    EMP_ADM["Rol: empleado · Cobranzas, Pagos e Impuestos"]
    EMP_RH["Rol: empleado · Selección, Asistencia y Capacitación"]

    EJ_COM -->|"Supervisa área"| EMP_COM
    EJ_DES -->|"Supervisa área"| EMP_DES
    EJ_ADM -->|"Supervisa área"| EMP_ADM
    EJ_RRHH -->|"Supervisa área"| EMP_RH

    ALC_GLB["Alcance Global · Feriados AR y avisos de toda la empresa"]
    ALC_PROY["Alcance Proyecto · Citas y entregas compartidas"]
    ALC_PRIV["Alcance Privado · Agenda personal por usuario (UID)"]

    ADM_SYS -->|"Emite"| ALC_GLB
    DIR_GEN -->|"Emite"| ALC_GLB
    EJ_DES -->|"Coordina"| ALC_PROY
    EMP_DES -->|"Agenda y ejecuta"| ALC_PROY
    EMP_COM -->|"Solo dueño UID"| ALC_PRIV
```

### A. Roles Base del Sistema (`RolUsuario`) y Regla de Agilidad

> [!NOTE]
> **Regla de Visibilidad Jerárquica & Agilidad (Sin Burocracia Bloqueante):**
> - **Visibilidad:** `admin` y `director` ven todos los departamentos; cada `ejecutivo` ve **todas las áreas de su departamento asignado** (ej. *Comercial* ve *Marketing* + *Ventas*); cada `empleado` ve únicamente su **área de trabajo asignada** y sus proyectos.
> - **Agilidad operativa:** Mientras la estructura crezca, el sistema aplica **candados informativos y trazabilidad de origen** en lugar de trabar pantallas pidiendo múltiples aprobaciones manuales entre oficinas. El orden y las etapas se respetan de forma natural al moverse por el flujo sin frenar al operador.

| Rol | Identidad y Uso | Responsabilidad y Alcance |
| :--- | :--- | :--- |
| **`admin`** | Cuenta institucional raíz (`wolftei`) | Administración técnica e infraestructura: alta inicial de usuarios (`director`, `ejecutivo`, `empleado`), gestión del catálogo de Departamentos/Áreas, mantenimiento técnico y acceso a configuraciones maestras. |
| **`director`** | Cuenta personal del dueño | Máxima conducción de negocio y estrategia: visibilidad transversal de **todos** los departamentos, tablero financiero consolidado, aprobación de excepciones (Luz Roja / descuentos) **y su propia agenda personal privada** separada del usuario técnico `admin`. *(Aunque al inicio comparta casi todo con `admin`, se modela separado para poder diferenciar privilegios técnicos vs. directivos sin romper el código).* |
| **`ejecutivo`** | Responsable / Líder de Departamento o Área | Gestión integral **dentro de su departamento o área asignada** (clientes, presupuestos, proyectos, citas y recordatorios para su área/equipo). Bloqueado para áreas ajenas, configuraciones maestras y finanzas globales de otros departamentos. |
| **`empleado`** | Operador / Analista / Dev / Soporte / Admin | Operación diaria en su **área asignada** y proyectos donde participa: seguimiento de tareas, hitos y citas de esos proyectos + su **agenda personal privada**. Sin acceso a sueldos, márgenes globales ni módulos ajenos. |

### B. Ficha de Usuario y Catálogo Organizacional (Firestore)
- **Colección `departamentos/{deptId}`:** `nombre`, `codigo` (`COM`, `DES`, `ADM`, `RRHH`, `DIR`), `responsableUid?`, `activo`.
- **Colección `areas/{areaId}`:** `departamentoId`, `nombre`, `codigo`, `activa`.
- **Colección `usuarios/{uid}`** *(indexada por `request.auth.uid` real para poder validar roles server-side en `firestore.rules` — OWASP A01)*:
  ```ts
  export type RolUsuario = 'admin' | 'director' | 'ejecutivo' | 'empleado';

  export interface UsuarioSistema {
    uid: string;
    username: string;
    email: string;
    nombreCompleto?: string;
    role: RolUsuario;
    departamentoId: string | null; // null para roles transversales (admin/director)
    areaId: string | null;
    activo: boolean;
    permisosExtra?: string[];       // Overrides granulares futuros
    permisosRestringidos?: string[];
    createdByUid?: string;
    createdAt?: string;
  }
  ```

### C. Estructura de Eventos en el Calendario & Proyectos (Sin clics innecesarios)
El lugar desde donde se agenda define automáticamente el **ámbito**, las **flags de quién lo genera** y su **privacidad**:

1. **Desde dentro de un Proyecto** (`ambito: 'proyecto'`):
   - Se agregan, ven y reprograman **citas/reuniones con el cliente, demos y entregas del proyecto**.
   - Hereda automáticamente `proyectoId`, `proyectoTitulo`, `clienteId`, `clienteNombre`, `departamentoId` y `creadoPorUid`.
   - Visible para los operadores habilitados en el proyecto/área y sincronizado al instante en el calendario.
2. **Directo desde el Calendario o Panel Lateral** (`ambito: 'personal'` por defecto):
   - Todo lo agendado ahí es **privado del usuario logueado** (bloqueos *"Ocupado"*, trabajo propio, recordatorios personales).
   - Filtrado estricto tanto en servicio como en `firestore.rules`: solo `creadoPorUid == request.auth.uid` puede leerlo o modificarlo.
3. **Eventos de Área / Departamento** (`ambito: 'area'`):
   - Disponible para `ejecutivo`, `director` y `admin` para avisos o hitos internos de un departamento/área concreta.
4. **Recordatorios Globales para toda la empresa** (`ambito: 'global'`):
   - Opción visible **únicamente** para roles con permiso superior (`admin` y `director`), protegida en UI y validada en `firestore.rules`.
5. **Feriados y Festividades Nacionales (AR):**
   - Permanecen como capa global automática para toda la organización.

---

## 8. Hoja de Ruta de Implementación Técnica

1. **Fase 0 — Cimientos de Identidad y RBAC:**
   - Definir `RolUsuario`, `PermisoSistema` y `AuthService` con detección de rol, departamento, área y helpers de permisos + `permissionGuard` en rutas y menú lateral dinámico.
   - Normalizar la lectura/registro de `/usuarios/{uid}` manteniendo compatibilidad total con la sesión `admin` actual.
2. **Fase 1 — Calendario Segmentado & Agenda dentro de Proyectos:**
   - Implementar eventos/citas y reprogramación directa dentro de cada Proyecto (`ambito: 'proyecto'`), agenda privada por usuario en el Calendario (`ambito: 'personal'`) y recordatorios globales habilitados por rol superior (`ambito: 'global'`), dejando listo `ambito: 'area'`.
3. **Fase 2 — Módulo de Administración de Organización y Usuarios:**
   - Pantalla para `admin` (y `director` según matriz final) para crear Departamentos, Áreas y dar de alta usuarios (`director`, `ejecutivo`, `empleado`) usando instancia secundaria de Firebase Auth para no cerrar la sesión del operador administrador.
4. **Fase 3 — Reesquematización Modular & Candados de Negocio:**
   - Migrar progresivamente `Comercial (CRM/Presupuestos)`, `Legales`, `Desarrollo y Soporte (Proyectos/Tickets)`, `Administración y Finanzas` y `Recursos Humanos` incorporando `departamentoId`/`areaId`, reglas de semáforo comercial y transiciones de estado bloqueadas (Contrato firmado + Anticipo acreditado → Arranque; Acta de Conformidad → Cobranza de saldo).
