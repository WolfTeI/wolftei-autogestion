use serde_json::{json, Value};

/// Catálogo inicial de blacklist comercial, costos de terceros y exclusiones estándar.
pub fn catalogo_blacklist_base() -> Vec<Value> {
    vec![
        json!({
            "id": "BLK_SCRAPING_PRIVADO",
            "codigo": "BLK_SCRAPING_PRIVADO",
            "categoria": "Restricción Legal / Ética",
            "tipoRegla": "bloqueado",
            "titulo": "NO REALIZABLE: Evasión de captchas, scraping abusivo o bypass de licencias",
            "reglaAlcance": "Prohibido ofrecer en preventa. WolfTeI no desarrolla herramientas de vulneración o elusión.",
            "costoAdicionalTipo": "Rechazar requerimiento en charla comercial",
            "activo": true,
            "esDefault": true
        }),
        json!({
            "id": "BLK_EVASION_FISCAL",
            "codigo": "BLK_EVASION_FISCAL",
            "categoria": "Restricción Normativa",
            "tipoRegla": "bloqueado",
            "titulo": "NO REALIZABLE: Facturación paralela sin respaldo fiscal ni trazabilidad",
            "reglaAlcance": "Todo módulo contable/ARCA debe respetar normativa vigente y auditoría contable.",
            "costoAdicionalTipo": "No realizable bajo política WolfTeI",
            "activo": true,
            "esDefault": true
        }),
        json!({
            "id": "HOSTING_VPS",
            "codigo": "HOSTING_VPS",
            "categoria": "Infraestructura",
            "tipoRegla": "costo_tercero",
            "titulo": "Hosting / VPS / Cloud (Hostinger, AWS, Firebase Blaze)",
            "reglaAlcance": "Abono directo del cliente; WolfTeI configura y entrega credenciales en bóveda.",
            "costoAdicionalTipo": "Costo externo mensual/anual del cliente",
            "activo": true,
            "esDefault": true
        }),
        json!({
            "id": "DOMINIO_DNS",
            "codigo": "DOMINIO_DNS",
            "categoria": "Infraestructura",
            "tipoRegla": "costo_tercero",
            "titulo": "Dominio (.com / .com.ar) y certificados DNS",
            "reglaAlcance": "Registro anual a nombre del cliente en NIC.ar o registrador internacional.",
            "costoAdicionalTipo": "Renovación anual externa",
            "activo": true,
            "esDefault": true
        }),
        json!({
            "id": "STORES_PUBLICACION",
            "codigo": "STORES_PUBLICACION",
            "categoria": "Tiendas Oficiales",
            "tipoRegla": "costo_tercero",
            "titulo": "Cuentas Google Play Console, Apple Developer o Microsoft Store",
            "reglaAlcance": "Fee oficial de tienda a cargo del cliente o tarifa de publicación aparte.",
            "costoAdicionalTipo": "Fee oficial de tienda externa",
            "activo": true,
            "esDefault": true
        }),
        json!({
            "id": "APIS_TERCEROS",
            "codigo": "APIS_TERCEROS",
            "categoria": "Integraciones Externas",
            "tipoRegla": "costo_tercero",
            "titulo": "APIs pagas (WhatsApp Business, SMS, Maps, OpenAI, ARCA externa)",
            "reglaAlcance": "Consumo por volumen abonado directamente por el cliente al proveedor.",
            "costoAdicionalTipo": "Pago por uso externo",
            "activo": true,
            "esDefault": true
        }),
        json!({
            "id": "NO_INCLUIDO_ALCANCE",
            "codigo": "NO_INCLUIDO_ALCANCE",
            "categoria": "Límite de Alcance",
            "tipoRegla": "exclusion",
            "titulo": "Carga histórica masiva de datos sin estructura o rediseño de marca",
            "reglaAlcance": "Excluido del desarrollo base salvo presupuesto anexo aprobado por Arquitectura.",
            "costoAdicionalTipo": "Cotización separada",
            "activo": true,
            "esDefault": true
        }),
    ]
}

/// Definiciones crudas de plantillas prearmadas para acelerar propuestas estándar de Ventas.
pub fn definiciones_plantillas_propuesta_base() -> Vec<Value> {
    vec![
        json!({
            "id": "TPL_WEB_CORPORATIVA",
            "codigo": "WEB_CORPORATIVA_PRO",
            "titulo": "Web Corporativa Institucional + Panel de Consultas",
            "plataforma": "Web",
            "stackRecomendado": "Angular + Cloud Firestore",
            "requerimientos": "Landing responsive SEO, formulario de leads, vitrina de servicios y panel de administración básico.",
            "tarifaHoraBase": 25.0,
            "margenRiesgoPercent": 10.0,
            "currency": "USD",
            "deliveryDays": 15,
            "warrantyDays": 30,
            "paymentTerms": "50% Seña al aprobar · 50% Contra Demo aprobada antes de entrega",
            "modulos": [
                { "name": "Diseño UI & Landing Responsive", "description": "Maquetación institucional adaptada a marca y SEO técnico.", "horasEstimadas": 20.0 },
                { "name": "Formulario de Contacto & Leads", "description": "Validación, anti-spam y sincronización con CRM.", "horasEstimadas": 12.0 },
                { "name": "Deploy, SSL y Capacitación", "description": "Puesta en producción, dominio y manual de uso.", "horasEstimadas": 8.0 }
            ],
            "esDefault": true
        }),
        json!({
            "id": "TPL_SISTEMA_PYME",
            "codigo": "SISTEMA_PYME_GESTION",
            "titulo": "Sistema PyME de Autogestión (Clientes, Stock y Cobros)",
            "plataforma": "Desktop",
            "stackRecomendado": "Angular + Tauri Rust + Firestore",
            "requerimientos": "Autenticación con roles, catálogo de productos/clientes, recibos PDF e historial operativo.",
            "tarifaHoraBase": 25.0,
            "margenRiesgoPercent": 15.0,
            "currency": "USD",
            "deliveryDays": 30,
            "warrantyDays": 30,
            "paymentTerms": "50% Seña para inicio en Desarrollo · 50% Contra Demo aprobada",
            "modulos": [
                { "name": "Auth & Control de Roles", "description": "Perfiles operativos y seguridad de acceso por área.", "horasEstimadas": 20.0 },
                { "name": "Gestión Comercial y Stock", "description": "Altas, bajas, búsqueda instantánea y reportes.", "horasEstimadas": 45.0 },
                { "name": "Caja, Recibos PDF & Auditoría", "description": "Cobranzas, saldos pendientes y exportación PDF/CSV.", "horasEstimadas": 35.0 }
            ],
            "esDefault": true
        }),
        json!({
            "id": "TPL_CATALOGO_WA",
            "codigo": "CATALOGO_WA_PWA",
            "titulo": "Catálogo Digital PWA + Carrito con Pedidos a WhatsApp",
            "plataforma": "Web",
            "stackRecomendado": "Angular PWA + Firestore + WhatsApp DeepLink",
            "requerimientos": "Catálogo autoadministrable con categorías, carrito rápido y orden formateada directo a WhatsApp.",
            "tarifaHoraBase": 25.0,
            "margenRiesgoPercent": 10.0,
            "currency": "USD",
            "deliveryDays": 20,
            "warrantyDays": 30,
            "paymentTerms": "50% Seña al aprobar · 50% Contra Demo aprobada",
            "modulos": [
                { "name": "Catálogo Web Mobile-First", "description": "Buscador por categoría, variantes y fotos optimizadas.", "horasEstimadas": 26.0 },
                { "name": "Carrito & Pedido a WhatsApp", "description": "Resumen automático listo para confirmar compra.", "horasEstimadas": 14.0 },
                { "name": "Panel Autoadministrable", "description": "Carga rápida de precios y disponibilidad.", "horasEstimadas": 16.0 }
            ],
            "esDefault": true
        }),
    ]
}
