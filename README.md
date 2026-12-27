# Poe2Learner — Build Optimizer, Crafting Guide & Price Overlay

Aplicación de escritorio (Electron + React + TypeScript + SQLite) y web para **Path of Exile 2** diseñada para importar builds, analizarlas con reglas deterministas e IA híbrida, planificar crafteos con probabilidades reales, detectar oportunidades en Trade2 y tasar objetos en tiempo real mediante overlay.

> **ToS-safe:** No lee memoria del juego ni inyecta DLLs. Solo usa archivos locales `.build`/`.json`/`.xml` (PoB2 / BuildPlanner), el árbol oficial público de GGG y peticiones HTTP respetuosas con *rate-limit* a la API pública de Trade2.

## Descarga directa (Windows 10/11)

No necesitas clonar el repositorio ni instalar Node.js: descarga el ejecutable directamente desde la última release.

- **[Descargar Instalador (Poe2Learner-Setup.exe)](https://github.com/AlbertoRusGomez/Poe2Learner/releases/latest/download/Poe2Learner-Setup.exe)** — recomendado (crea acceso directo y conserva tus datos al actualizar).
- **[Descargar Portable (Poe2Learner-Portable.exe)](https://github.com/AlbertoRusGomez/Poe2Learner/releases/latest/download/Poe2Learner-Portable.exe)** — sin instalación.
- [Ver todas las versiones y notas de cambios](https://github.com/AlbertoRusGomez/Poe2Learner/releases/latest)
- [SHA256SUMS.txt](https://github.com/AlbertoRusGomez/Poe2Learner/releases/latest/download/SHA256SUMS.txt) — hashes SHA-256 generados automáticamente por GitHub Actions.

> **Aviso de Windows SmartScreen y falsos positivos:** Al ser un proyecto de código abierto compilado en GitHub Actions **sin certificado de firma digital de pago**, Windows SmartScreen puede mostrar *«Windows protegió tu PC»* la primera vez que lo abras (**Más información → Ejecutar de todas formas**), y algún motor heurístico de VirusTotal puede marcar 1 falso positivo. Puedes comprobar el código fuente completo aquí mismo y validar el archivo descargado con:
> ```powershell
> Get-FileHash .\Poe2Learner-Setup.exe -Algorithm SHA256
> ```

---

## Funcionalidades principales

- **Importador y biblioteca local (`SQLite`):**
  - Arrastra o selecciona archivos **`.build`**, **`.json`** o **`.xml` de Path of Building (PoE2)**.
  - Escaneo automático de builds locales en `Documents\Path of Building (PoE2)\Builds` y `Documents\My Games\Path of Exile 2\BuildPlanner`.
  - Soporte para códigos de exportación de PoB2 (`eNr...`).
  - Guardado automático, carga rápida y borrado desde la pantalla de inicio.
- **Character Overview:**
  - Equipo equipado por **SET I / SET II** (y **SET III** cuando la build lo incluye), con iconos oficiales `.webp` de equipo, runas y *Soul Cores*.
  - Estadísticas principales y **panel desplegable de estadísticas extendidas de PoB2** (*Atributos*, *EHP / Max Hit*, *Evade / Deflection*, *Spirit*, *Movement Speed*, *Ofensiva*).
  - Listado de gemas activas y soportes con nivel, calidad (`Q%`), DPS estimado/real (con soporte opcional a PoB2 Headless) y botón **Copiar para PoB2** (XML preconfigurado automáticamente con la habilidad principal de daño).
  - **Árbol de pasivas interactivo** usando los datos y sprites oficiales de GGG (`grindinggear/poe2-skilltree-export`), con medallón de ascendencia, joyas/círculo único por isla desconectada y emblemas por grupo de nodos.
- **Slot Optimizer (Determinista + IA híbrida):**
  - Auditoría determinista de afijos, tiers, overcap de resistencias, huecos de joya, niveles/calidad de gemas y detección de armas a dos manos.
  - Análisis con IA (**Groq** o **Google AI Studio / Gemini** con tu propia API key cifrada localmente con `safeStorage`), con validador anti-alucinaciones y filtros de prioridad (*AoE*, *Single Target*, *Supervivencia*, *Chaos Res*, *Bajo presupuesto*, *Min-max*, *Crítico*).
  - Informe con cambios expandibles inline (`Market`, `Craftear`, `Guardar`), evolución de **DPS antes → después** (global y por gema), detección de gemas mejorables (`calidad < 20%` / `nivel < 20`), vista previa visual del árbol (*antes / después*) y exportación a `.build`.
  - **Chat IA a pantalla completa** con botón **Aplicar al informe** en cada respuesta.
- **Crafting Guide (Fase 3):**
  - Selector de slot (con único botón *Ring*), base óptima, control interactivo de `iLvl` y niveles de presupuesto (**Básico / Intermedio / Min-max**).
  - Cabecera fija (*sticky*) con lista en vivo de **currencies y omens exactos** (ej. *Greater Essence of Thawing*, *Omen of Dextral Exaltation*).
  - Cálculo matemático exacto por pesos (`weight / pool`), nombres reales de Essences de PoE2 y pasos de recuperación (**SI NO SALE**) cuando la probabilidad es `< 100%`.
- **Market & Profit:**
  - **Profit Crafting** y **Flips / Bases** por presupuesto (*Bajo / Intermedio / Alto*) con consultas en vivo y cacheadas a Trade2 (`Instant Buyout / Any`).
  - **Lista de compras (Wishlist)** para guardar mejoras recomendadas desde el Optimizer y seguir el progreso de tu build.
- **Price Overlay (NPC vs Mercado):**
  - Overlay transparente en la esquina superior derecha de PoE2 con **Auto-Hover** en inglés y español (sin bloquear tu `Ctrl+C` ni tus capturas fuera del juego).
  - Rango de precio mínimo–máximo con iconos y nombres en español, control adaptativo de *rate-limit* (`x-rate-limit-ip`), caché SQLite de 60 min y **resumen compacto de drops de la sesión**.

---

## Requisitos

- **Node.js** 18+ (recomendado 20 LTS)
- **npm** 9+
- **Windows 10/11** para el empaquetado `.exe` y el *Price Overlay* (Auto-Hover Win32)

---

## Instalación y desarrollo

```powershell
# 1. Clonar el repositorio
git clone https://github.com/AlbertoRusGomez/Poe2Learner.git
cd Poe2Learner

# 2. Instalar dependencias (recompila better-sqlite3 para Electron)
npm install

# 3. Ejecutar en navegador (http://127.0.0.1:5173)
npm run dev

# 4. Ejecutar como aplicación de escritorio (Electron)
npm run start
```

> **Nota sobre datos y claves:** Las builds guardadas, la caché de precios y las API keys (cifradas con `safeStorage`) se almacenan localmente en `%APPDATA%\poe2-build-optimizer\poe2-optimizer.db`. Nunca se suben al repositorio.

---

## Generar ejecutable e instalador (.exe en Windows)

```powershell
# Generar instalador NSIS + ejecutable portable en la carpeta release/
npm run dist

# O por separado:
npm run dist:installer   # release/Poe2Learner-Setup.exe
npm run dist:portable    # release/Poe2Learner-Portable.exe
npm run dist:dir         # Carpeta desempaquetada para pruebas rápidas
```

---

## Importar tu build desde Path of Exile 2

1. Abre **Path of Building Community (PoE2)** → *Import/Export Build*.
2. Inicia sesión con tu cuenta oficial de Path of Exile (**Steam**, Email, Epic o consola) e importa tu personaje.
3. Guarda la build (no necesitas configurar *Main Skill* manualmente).
4. En **Poe2Learner**, pulsa **«Importar desde Path of Building 2»** en la pantalla de inicio: detectará automáticamente tu `.xml` local y calculará afijos, gemas, árbol y DPS.

---

## Stack técnico

- **Desktop:** Electron 28, `electron-builder`, `better-sqlite3`
- **Frontend:** React 18, TypeScript, Vite 4, Tailwind CSS 3, Zustand, Lucide Icons
- **Integraciones:** GitHub oficial `poe2-skilltree-export`, PoE2 Trade2 API, Groq / Google AI Studio (BYOK), PoB2 XML / Headless opcional

---

## Licencia

Proyecto personal de código abierto para fines educativos y de mejora de builds en Path of Exile 2.
