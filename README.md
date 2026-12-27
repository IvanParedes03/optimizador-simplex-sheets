---
title: Optimizador Simplex
emoji: 🏢
colorFrom: yellow
colorTo: red
sdk: docker
app_port: 7860
pinned: false
license: mit
short_description: Solver de LPs y MILPs para Google Sheets (HiGHS WASM + FastAPI)
---

# Optimizador Simplex para Google Sheets (Add-on + HiGHS WASM)

Complemento interactivo para **Google Sheets** que resuelve problemas de **Programación Lineal (LP)** y **Programación Entera / Binaria (MILP)** **100% en el navegador del usuario** usando [HiGHS WebAssembly](https://github.com/ERGO-Code/highs-js).

- **Costo \$0:** sin servidores, sin tarjeta de crédito, sin *cold starts* y sin límites de usuarios.
- **Privacidad total:** los datos de tu hoja nunca salen de tu navegador.
- **Permisos mínimos (no sensibles):** solo `spreadsheets.currentonly` y `script.container.ui`.

---

## Estructura del proyecto

- `appsscript.json`: Manifiesto del complemento de Google Sheets (permisos mínimos no sensibles).
- `mainSolver.gs`: Puente de Google Apps Script (menú, generador de plantillas con presets, selector de rangos libre y escritor de `Informe_Detallado`). Compatible también con hojas antiguas `Modelo_Dinamico`.
- `Sidebar.html`: Barra lateral interactiva con:
  - Motor **HiGHS WASM** precargado (con fallback automático entre CDNs).
  - **Modo Plantilla** (presets 2D, Minimización, Binario y personalizado) y **Modo Libre** (selector de celdas estilo Excel Solver).
  - Vista previa matemática en vivo.
  - **Gráfico interactivo 2D** de región factible, restricciones y punto óptimo.
  - **Simulador "¿Qué pasaría si...?"** con deslizadores en tiempo real.
- `docs/privacy.html` y `docs/terms.html`: Páginas estáticas listas para GitHub Pages (requeridas para publicar gratis en Google Workspace Marketplace).
- `app.py`, `Dockerfile`, `requirements.txt`: Backend FastAPI/PuLP opcional (corregido y endurecido) por si deseas mantener una API REST en Hugging Face.

---

## Fase 1: Probarlo ahora mismo en Google Sheets (2 minutos)

### Opción A — Manual (sin instalar nada)
1. Abre un Google Sheet nuevo y ve a **Extensiones → Apps Script**.
2. En el menú izquierdo, abre **Configuración del proyecto** (ícono de engranaje) y marca **"Mostrar el archivo de manifiesto `appsscript.json` en el editor"**.
3. Reemplaza el contenido de `appsscript.json` con el archivo [appsscript.json](appsscript.json).
4. En el archivo `Código.gs` (o renómbralo a `mainSolver.gs`), pega el contenido de [mainSolver.gs](mainSolver.gs).
5. Crea un archivo HTML llamado exactamente **`Sidebar`** (`+` → `HTML` → `Sidebar`) y pega el contenido de [Sidebar.html](Sidebar.html).
6. Guarda todo, recarga tu Google Sheet y abre **Extensiones → Optimizador Simplex → Abrir Optimizador Interactivo**.

### Opción B — Con `clasp` (CLI oficial de Google)
```bash
npm install -g @google/clasp
clasp login
clasp clone <TU_SCRIPT_ID>
clasp push
```
*(El archivo `.claspignore` ya está configurado para subir solo los 3 archivos de Apps Script).*

### Vista previa local rápida
También puedes abrir `Sidebar.html` directamente en Chrome/Edge para probar el motor HiGHS WASM, el gráfico 2D y los deslizadores *What-If* con un ejemplo precargado.

---

## Fase 2: Publicarlo gratis para todo el mundo (Google Workspace Marketplace)

1. **Aloja la privacidad gratis:** Sube el repo a GitHub y activa **GitHub Pages** desde la carpeta `/docs` para obtener tus URLs de `privacy.html` y `terms.html`.
2. **Proyecto Google Cloud (gratis):** Crea un proyecto en [Google Cloud Console](https://console.cloud.google.com/), habilita **Google Workspace Marketplace SDK** y configura la pantalla de consentimiento OAuth usando únicamente los scopes `spreadsheets.currentonly` y `script.container.ui`.
3. **Vincula el Apps Script:** En *Configuración del proyecto* de Apps Script, pega el **Número de proyecto** de Google Cloud.
4. **Publica la ficha:** En *Google Workspace Marketplace SDK → Configuración de la app y Ficha de Store*, sube un ícono (`128x128`), capturas de la barra lateral, tus URLs de privacidad/términos y envía a revisión gratuita.
