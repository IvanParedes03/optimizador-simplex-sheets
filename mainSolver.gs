/**
 * @OnlyCurrentDoc
 *
 * Optimizador Simplex / HiGHS — Complemento para Google Sheets
 * Resuelve modelos de Programación Lineal (LP) y Entera Mixta (MILP)
 * 100% en el navegador del usuario mediante HiGHS WebAssembly (costo $0, sin servidor).
 */

const SHEET_MODELO_NUEVO = "Modelo_Simplex";
const SHEET_MODELO_LEGACY = "Modelo_Dinamico";
const SHEET_INFORME = "Informe_Detallado";

/**
 * Se ejecuta cuando el usuario instala el complemento desde Google Workspace Marketplace.
 */
function onInstall(e) {
  onOpen(e);
}

/**
 * Crea el menú del complemento al abrir la hoja de cálculo.
 * Respeta AuthMode.NONE para cumplir con los requisitos de Editor Add-ons.
 */
function onOpen(e) {
  const ui = SpreadsheetApp.getUi();
  ui.createAddonMenu()
    .addItem("Abrir Optimizador Interactivo", "abrirSidebar")
    .addSeparator()
    .addItem("Crear Plantilla con Ejemplo 2D", "crearPlantillaEjemploRapido")
    .addItem("Limpiar Resultados", "limpiarSoloResultados")
    .addToUi();
}

/**
 * Abre la barra lateral interactiva (donde corre HiGHS WebAssembly).
 */
function abrirSidebar() {
  const html = HtmlService.createHtmlOutputFromFile("Sidebar")
    .setTitle("Optimizador Simplex (HiGHS)")
    .setWidth(340);
  SpreadsheetApp.getUi().showSidebar(html);
}

/**
 * Acceso rápido desde el menú para crear una plantilla de ejemplo lista para resolver.
 */
function crearPlantillaEjemploRapido() {
  generarPlantilla({
    nVars: 2,
    nRestr: 3,
    preset: "carpinteria"
  });
  abrirSidebar();
}

/**
 * Genera una plantilla estructurada y validada en la hoja "Modelo_Simplex".
 * Soporta presets educativos y configuraciones personalizadas.
 *
 * @param {Object} config { nVars: number, nRestr: number, preset: string }
 * @returns {Object} Resumen de la plantilla creada
 */
function generarPlantilla(config) {
  const cfg = config || {};
  const preset = cfg.preset || "blanco";

  let sentido = "MAXIMIZAR";
  let varNames = [];
  let objCoeffs = [];
  let varTypes = [];
  let varMins = [];
  let varMaxs = [];
  let restricciones = [];

  if (preset === "carpinteria") {
    sentido = "MAXIMIZAR";
    varNames = ["Mesas", "Sillas"];
    objCoeffs = [50, 30];
    varTypes = ["Continua", "Continua"];
    varMins = [0, 0];
    varMaxs = ["", ""];
    restricciones = [
      { nombre: "Horas Carpintería", coeffs: [2, 1], signo: "<=", rhs: 100 },
      { nombre: "Horas Acabado", coeffs: [1, 2], signo: "<=", rhs: 80 },
      { nombre: "Demanda Máx. Mesas", coeffs: [1, 0], signo: "<=", rhs: 40 }
    ];
  } else if (preset === "dieta") {
    sentido = "MINIMIZAR";
    varNames = ["Alimento_A", "Alimento_B"];
    objCoeffs = [4, 6];
    varTypes = ["Continua", "Continua"];
    varMins = [0, 0];
    varMaxs = ["", ""];
    restricciones = [
      { nombre: "Proteínas (g)", coeffs: [3, 2], signo: ">=", rhs: 18 },
      { nombre: "Vitaminas (mg)", coeffs: [1, 3], signo: ">=", rhs: 15 },
      { nombre: "Límite Calórico", coeffs: [2, 1], signo: "<=", rhs: 20 }
    ];
  } else if (preset === "entero") {
    sentido = "MAXIMIZAR";
    varNames = ["Proyecto_A", "Proyecto_B", "Proyecto_C"];
    objCoeffs = [120, 95, 70];
    varTypes = ["Binaria", "Binaria", "Binaria"];
    varMins = [0, 0, 0];
    varMaxs = [1, 1, 1];
    restricciones = [
      { nombre: "Presupuesto ($k)", coeffs: [60, 45, 35], signo: "<=", rhs: 100 },
      { nombre: "Horas Equipo", coeffs: [40, 35, 20], signo: "<=", rhs: 80 }
    ];
  } else {
    const nVars = Math.max(1, Math.min(100, parseInt(cfg.nVars, 10) || 2));
    const nRestr = Math.max(1, Math.min(100, parseInt(cfg.nRestr, 10) || 2));
    sentido = (cfg.sentido || "MAXIMIZAR").toUpperCase() === "MINIMIZAR" ? "MINIMIZAR" : "MAXIMIZAR";

    for (let i = 1; i <= nVars; i++) {
      varNames.push("X" + i);
      objCoeffs.push(0);
      varTypes.push("Continua");
      varMins.push(0);
      varMaxs.push("");
    }
    for (let r = 1; r <= nRestr; r++) {
      restricciones.push({
        nombre: "R" + r,
        coeffs: new Array(nVars).fill(0),
        signo: "<=",
        rhs: 0
      });
    }
  }

  const nVars = varNames.length;
  const nRestr = restricciones.length;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_MODELO_NUEVO);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_MODELO_NUEVO);
  } else {
    sheet.clear();
  }
  ss.setActiveSheet(sheet);

  // --- ESTILOS BASE ---
  const COLOR_NAVY = "#1a365d";
  const COLOR_BLUE = "#2b6cb0";
  const COLOR_LIGHT_BLUE = "#ebf8ff";
  const COLOR_YELLOW = "#fefcbf";
  const COLOR_GRAY = "#f7fafc";
  const COLOR_BORDER = "#cbd5e0";

  // --- SECCIÓN 1: OBJETIVO ---
  sheet.getRange(1, 1, 1, nVars + 3).merge()
    .setValue("1. CONFIGURACIÓN DEL PROBLEMA")
    .setFontWeight("bold").setFontColor("#FFFFFF").setBackground(COLOR_NAVY);

  sheet.getRange("A2").setValue("Sentido:").setFontWeight("bold").setBackground(COLOR_GRAY);
  const reglaSentido = SpreadsheetApp.newDataValidation()
    .requireValueInList(["MAXIMIZAR", "MINIMIZAR"], true)
    .setAllowInvalid(false)
    .build();
  sheet.getRange("B2")
    .setValue(sentido)
    .setDataValidation(reglaSentido)
    .setBackground(COLOR_YELLOW)
    .setFontWeight("bold")
    .setHorizontalAlignment("center")
    .setBorder(true, true, true, true, null, null, COLOR_BORDER, SpreadsheetApp.BorderStyle.SOLID);

  // --- SECCIÓN 2: VARIABLES Y FUNCIÓN OBJETIVO ---
  sheet.getRange(4, 1, 1, nVars + 1).merge()
    .setValue("2. VARIABLES DE DECISIÓN Y FUNCIÓN OBJETIVO (Z)")
    .setFontWeight("bold").setFontColor("#FFFFFF").setBackground(COLOR_NAVY);

  sheet.getRange(5, 1).setValue("Variable").setFontWeight("bold").setFontColor("#FFFFFF").setBackground(COLOR_BLUE).setHorizontalAlignment("center");
  sheet.getRange(5, 2, 1, nVars).setValues([varNames])
    .setFontWeight("bold").setFontColor("#FFFFFF").setBackground(COLOR_BLUE).setHorizontalAlignment("center");

  sheet.getRange(6, 1).setValue("Coeficiente Z").setFontWeight("bold").setBackground(COLOR_LIGHT_BLUE);
  sheet.getRange(6, 2, 1, nVars).setValues([objCoeffs])
    .setBackground("#FFFFFF").setHorizontalAlignment("center")
    .setBorder(true, true, true, true, true, true, COLOR_BORDER, SpreadsheetApp.BorderStyle.SOLID);

  sheet.getRange(7, 1).setValue("Tipo").setFontWeight("bold").setBackground(COLOR_GRAY);
  const reglaTipo = SpreadsheetApp.newDataValidation()
    .requireValueInList(["Continua", "Entera", "Binaria"], true)
    .setAllowInvalid(false)
    .build();
  sheet.getRange(7, 2, 1, nVars).setValues([varTypes])
    .setDataValidation(reglaTipo)
    .setBackground(COLOR_GRAY).setHorizontalAlignment("center")
    .setBorder(true, true, true, true, true, true, COLOR_BORDER, SpreadsheetApp.BorderStyle.SOLID);

  sheet.getRange(8, 1).setValue("Cota Mín (vacío = libre)").setFontWeight("bold").setBackground(COLOR_GRAY);
  sheet.getRange(8, 2, 1, nVars).setValues([varMins])
    .setHorizontalAlignment("center")
    .setBorder(true, true, true, true, true, true, COLOR_BORDER, SpreadsheetApp.BorderStyle.SOLID);

  sheet.getRange(9, 1).setValue("Cota Máx (vacío = ∞)").setFontWeight("bold").setBackground(COLOR_GRAY);
  sheet.getRange(9, 2, 1, nVars).setValues([varMaxs])
    .setHorizontalAlignment("center")
    .setBorder(true, true, true, true, true, true, COLOR_BORDER, SpreadsheetApp.BorderStyle.SOLID);

  // --- SECCIÓN 3: RESTRICCIONES ---
  const filaSecRestr = 11;
  const totalColsRestr = nVars + 3; // Nombre + nVars + Signo + RHS
  sheet.getRange(filaSecRestr, 1, 1, totalColsRestr).merge()
    .setValue("3. RESTRICCIONES")
    .setFontWeight("bold").setFontColor("#FFFFFF").setBackground(COLOR_NAVY);

  const cabeceraRestr = ["Nombre", ...varNames, "Signo", "Límite (RHS)"];
  sheet.getRange(filaSecRestr + 1, 1, 1, totalColsRestr).setValues([cabeceraRestr])
    .setFontWeight("bold").setFontColor("#FFFFFF").setBackground(COLOR_BLUE).setHorizontalAlignment("center");

  const filasRestr = restricciones.map(r => [r.nombre, ...r.coeffs, r.signo, r.rhs]);
  const rangoRestr = sheet.getRange(filaSecRestr + 2, 1, nRestr, totalColsRestr);
  rangoRestr.setValues(filasRestr)
    .setHorizontalAlignment("center")
    .setBorder(true, true, true, true, true, true, COLOR_BORDER, SpreadsheetApp.BorderStyle.SOLID);
  sheet.getRange(filaSecRestr + 2, 1, nRestr, 1).setHorizontalAlignment("left").setBackground(COLOR_GRAY).setFontWeight("bold");

  const reglaSigno = SpreadsheetApp.newDataValidation()
    .requireValueInList(["<=", ">=", "="], true)
    .setAllowInvalid(false)
    .build();
  sheet.getRange(filaSecRestr + 2, nVars + 2, nRestr, 1)
    .setDataValidation(reglaSigno)
    .setBackground(COLOR_LIGHT_BLUE)
    .setFontWeight("bold");

  // --- SECCIÓN 4: RESUMEN RÁPIDO EN LA MISMA HOJA ---
  const colRes = totalColsRestr + 2;
  sheet.getRange(1, colRes, 1, 2).merge()
    .setValue("4. RESUMEN DE SOLUCIÓN")
    .setFontWeight("bold").setFontColor("#FFFFFF").setBackground(COLOR_NAVY).setHorizontalAlignment("center");

  sheet.getRange(2, colRes, 3, 1).setValues([["Estado:"], ["Valor Óptimo (Z):"], ["Ecuación:"]])
    .setFontWeight("bold").setBackground(COLOR_GRAY).setHorizontalAlignment("right");
  sheet.getRange(2, colRes + 1, 3, 1)
    .setValues([["Pendiente"], ["-"], ["-"]])
    .setBackground(COLOR_YELLOW).setFontWeight("bold").setHorizontalAlignment("center")
    .setBorder(true, true, true, true, true, true, COLOR_BORDER, SpreadsheetApp.BorderStyle.SOLID);

  sheet.autoResizeColumns(1, colRes + 1);
  if (sheet.getColumnWidth(1) < 155) sheet.setColumnWidth(1, 155);
  if (sheet.getColumnWidth(colRes + 1) < 180) sheet.setColumnWidth(colRes + 1, 180);

  return {
    sheetName: SHEET_MODELO_NUEVO,
    nVars: nVars,
    nRestr: nRestr,
    preset: preset
  };
}

/**
 * Lee automáticamente el modelo desde "Modelo_Simplex" (nuevo)
 * o "Modelo_Dinamico" (plantilla anterior compatible).
 *
 * @returns {Object} Modelo normalizado listo para HiGHS en la barra lateral
 */
function leerModeloDesdePlantilla() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const activeSheet = ss.getActiveSheet();

  // Prioridad: hoja activa si es una de las plantillas; si no, buscar Modelo_Simplex y luego Modelo_Dinamico
  let sheet = null;
  let formato = null;

  if (activeSheet.getName() === SHEET_MODELO_NUEVO) {
    sheet = activeSheet;
    formato = "nuevo";
  } else if (activeSheet.getName() === SHEET_MODELO_LEGACY) {
    sheet = activeSheet;
    formato = "legacy";
  } else if (ss.getSheetByName(SHEET_MODELO_NUEVO)) {
    sheet = ss.getSheetByName(SHEET_MODELO_NUEVO);
    formato = "nuevo";
  } else if (ss.getSheetByName(SHEET_MODELO_LEGACY)) {
    sheet = ss.getSheetByName(SHEET_MODELO_LEGACY);
    formato = "legacy";
  } else {
    throw new Error(
      "No se encontró la hoja 'Modelo_Simplex' ni 'Modelo_Dinamico'. Crea una plantilla en la pestaña Plantilla o usa el Modo Libre."
    );
  }

  return formato === "nuevo" ? _leerFormatoNuevo(sheet) : _leerFormatoLegacy(sheet);
}

/**
 * Lee el formato mejorado de Modelo_Simplex.
 */
function _leerFormatoNuevo(sheet) {
  const sentidoRaw = String(sheet.getRange("B2").getValue() || "MAXIMIZAR").trim().toUpperCase();
  const sentido = sentidoRaw.startsWith("MIN") ? "MINIMIZAR" : "MAXIMIZAR";

  const maxCols = Math.min(sheet.getLastColumn(), 120);
  if (maxCols < 2) {
    throw new Error("La plantilla no contiene variables en la fila 5.");
  }

  const filaNombres = sheet.getRange(5, 2, 1, maxCols - 1).getValues()[0];
  const varNames = [];
  for (let i = 0; i < filaNombres.length; i++) {
    const val = filaNombres[i];
    if (val === "" || val === null || val === undefined) break;
    varNames.push(String(val).trim());
  }

  const nVars = varNames.length;
  if (nVars === 0) {
    throw new Error("No se encontraron nombres de variables a partir de la celda B5.");
  }

  const objRow = sheet.getRange(6, 2, 1, nVars).getValues()[0];
  const typeRow = sheet.getRange(7, 2, 1, nVars).getValues()[0];
  const minRow = sheet.getRange(8, 2, 1, nVars).getValues()[0];
  const maxRow = sheet.getRange(9, 2, 1, nVars).getValues()[0];

  const variables = varNames.map((name, i) => {
    const tipoRaw = String(typeRow[i] || "Continua").trim().toLowerCase();
    let type = "Continuous";
    if (tipoRaw.startsWith("ent") || tipoRaw.startsWith("int")) type = "Integer";
    else if (tipoRaw.startsWith("bin")) type = "Binary";

    const lower = _parseOptionalBound(minRow[i], type === "Binary" ? 0 : null);
    const upper = _parseOptionalBound(maxRow[i], type === "Binary" ? 1 : null);

    return {
      name: name,
      coeff: _parseNumberStrict(objRow[i], "Coeficiente Z de " + name),
      type: type,
      lower: lower,
      upper: upper
    };
  });

  const lastRow = sheet.getLastRow();
  const filaInicioRestr = 13;
  const restricciones = [];

  if (lastRow >= filaInicioRestr) {
    const numFilas = lastRow - filaInicioRestr + 1;
    const datosRestr = sheet.getRange(filaInicioRestr, 1, numFilas, nVars + 3).getValues();

    datosRestr.forEach((fila, idx) => {
      const nombreRaw = fila[0];
      const signoRaw = fila[nVars + 1];
      const rhsRaw = fila[nVars + 2];

      const filaVacia = fila.every(c => c === "" || c === null || c === undefined);
      if (filaVacia) return;

      if (rhsRaw === "" || rhsRaw === null || rhsRaw === undefined) return;

      const nombre = nombreRaw ? String(nombreRaw).trim() : "R" + (idx + 1);
      const coeffs = [];
      for (let j = 0; j < nVars; j++) {
        coeffs.push(_parseNumberStrict(fila[j + 1], "Coeficiente de " + varNames[j] + " en " + nombre));
      }

      restricciones.push({
        nombre: nombre,
        coeffs: coeffs,
        signo: _normalizarSigno(signoRaw, nombre),
        rhs: _parseNumberStrict(rhsRaw, "Límite (RHS) de " + nombre)
      });
    });
  }

  return {
    sourceMode: "plantilla",
    sheetName: sheet.getName(),
    formato: "nuevo",
    sentido: sentido,
    variables: variables,
    restricciones: restricciones
  };
}

/**
 * Lee el formato anterior de Modelo_Dinamico para mantener compatibilidad 100%.
 */
function _leerFormatoLegacy(sheet) {
  const sentidoRaw = String(sheet.getRange("B2").getValue() || "MAXIMIZAR").trim().toUpperCase();
  const sentido = sentidoRaw.startsWith("MIN") ? "MINIMIZAR" : "MAXIMIZAR";

  const fila5 = sheet.getRange(5, 1, 1, 60).getValues()[0];
  const varNames = [];
  for (let i = 0; i < fila5.length; i++) {
    const val = fila5[i];
    if (val === "" || val === null || val === undefined) break;
    varNames.push(String(val).trim());
  }

  const nVars = varNames.length;
  if (nVars === 0) {
    throw new Error("No se encontraron variables en la fila 5 de 'Modelo_Dinamico'.");
  }

  const objRow = sheet.getRange(6, 1, 1, nVars).getValues()[0];
  const variables = varNames.map((name, i) => ({
    name: name,
    coeff: _parseNumberStrict(objRow[i], "Coeficiente Z de " + name),
    type: "Continuous",
    lower: 0,
    upper: null
  }));

  const lastRow = sheet.getLastRow();
  const restricciones = [];
  if (lastRow >= 10) {
    const datosRestr = sheet.getRange(10, 1, lastRow - 9, nVars + 2).getValues();
    datosRestr.forEach((fila, i) => {
      if (fila[nVars + 1] === "" || fila[nVars + 1] === null || fila[nVars + 1] === undefined) return;
      const nombre = "R" + (i + 1);
      const coeffs = fila.slice(0, nVars).map((c, j) =>
        _parseNumberStrict(c, "Coeficiente de " + varNames[j] + " en " + nombre)
      );
      restricciones.push({
        nombre: nombre,
        coeffs: coeffs,
        signo: _normalizarSigno(fila[nVars], nombre),
        rhs: _parseNumberStrict(fila[nVars + 1], "Límite (RHS) de " + nombre)
      });
    });
  }

  return {
    sourceMode: "plantilla",
    sheetName: sheet.getName(),
    formato: "legacy",
    sentido: sentido,
    variables: variables,
    restricciones: restricciones
  };
}

/**
 * Devuelve la referencia A1 del rango actualmente seleccionado por el usuario (para Modo Libre).
 */
function obtenerSeleccionActual() {
  const sheet = SpreadsheetApp.getActiveSheet();
  const range = sheet.getActiveRange();
  if (!range) {
    throw new Error("Selecciona al menos una celda en la hoja.");
  }
  return {
    sheetName: sheet.getName(),
    a1Notation: range.getA1Notation(),
    rows: range.getNumRows(),
    cols: range.getNumColumns()
  };
}

/**
 * Lee un modelo desde rangos arbitrarios elegidos por el usuario en la hoja activa (Modo Libre).
 *
 * @param {Object} rangos { sentido, varNamesRange, objRange, matrixRange, signsRange, rhsRange, restrNamesRange, defaultType, allowNegative }
 */
function leerModeloDesdeRangos(rangos) {
  const sheet = SpreadsheetApp.getActiveSheet();
  if (!rangos || !rangos.objRange || !rangos.matrixRange || !rangos.signsRange || !rangos.rhsRange) {
    throw new Error("Completa los rangos de Objetivo, Matriz, Signos y Límites (RHS).");
  }

  const objValues = _flattenRowOrCol(sheet.getRange(rangos.objRange).getValues());
  const nVars = objValues.length;
  if (nVars === 0) {
    throw new Error("El rango de coeficientes de Z está vacío.");
  }

  let varNames = [];
  if (rangos.varNamesRange && rangos.varNamesRange.trim() !== "") {
    const rawNames = _flattenRowOrCol(sheet.getRange(rangos.varNamesRange.trim()).getValues());
    if (rawNames.length !== nVars) {
      throw new Error("Los nombres de variables (" + rawNames.length + ") no coinciden con los coeficientes de Z (" + nVars + ").");
    }
    varNames = rawNames.map((v, i) => (v ? String(v).trim() : "X" + (i + 1)));
  } else {
    for (let i = 1; i <= nVars; i++) varNames.push("X" + i);
  }

  const defaultType = rangos.defaultType || "Continuous";
  const allowNegative = Boolean(rangos.allowNegative);
  const variables = varNames.map((name, i) => ({
    name: name,
    coeff: _parseNumberStrict(objValues[i], "Coeficiente Z de " + name),
    type: defaultType,
    lower: defaultType === "Binary" ? 0 : (allowNegative ? null : 0),
    upper: defaultType === "Binary" ? 1 : null
  }));

  const matrix = sheet.getRange(rangos.matrixRange).getValues();
  const signs = _flattenRowOrCol(sheet.getRange(rangos.signsRange).getValues());
  const rhsList = _flattenRowOrCol(sheet.getRange(rangos.rhsRange).getValues());
  let restrNames = [];
  if (rangos.restrNamesRange && rangos.restrNamesRange.trim() !== "") {
    restrNames = _flattenRowOrCol(sheet.getRange(rangos.restrNamesRange.trim()).getValues());
  }

  if (matrix.length !== signs.length || matrix.length !== rhsList.length) {
    throw new Error(
      "El número de filas no coincide: Matriz=" + matrix.length +
      ", Signos=" + signs.length + ", RHS=" + rhsList.length + "."
    );
  }
  if (matrix[0] && matrix[0].length !== nVars) {
    throw new Error(
      "La matriz tiene " + matrix[0].length + " columnas, pero la función objetivo tiene " + nVars + " variables."
    );
  }

  const restricciones = matrix.map((row, idx) => {
    const nombre = restrNames[idx] ? String(restrNames[idx]).trim() : "R" + (idx + 1);
    return {
      nombre: nombre,
      coeffs: row.map((val, j) => _parseNumberStrict(val, "Coeficiente de " + varNames[j] + " en " + nombre)),
      signo: _normalizarSigno(signs[idx], nombre),
      rhs: _parseNumberStrict(rhsList[idx], "RHS de " + nombre)
    };
  });

  const sentido = String(rangos.sentido || "MAXIMIZAR").toUpperCase().startsWith("MIN") ? "MINIMIZAR" : "MAXIMIZAR";

  return {
    sourceMode: "libre",
    sheetName: sheet.getName(),
    formato: "libre",
    sentido: sentido,
    variables: variables,
    restricciones: restricciones
  };
}

/**
 * Escribe el resultado calculado por HiGHS en la barra lateral hacia la hoja de cálculo
 * (actualiza resumen en la hoja modelo y genera el Informe_Detallado).
 */
function escribirResultadosEnHoja(resultado, modelo) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  // 1. Actualizar resumen en la hoja de plantilla si corresponde
  if (modelo && modelo.sourceMode === "plantilla") {
    const sheetModelo = ss.getSheetByName(modelo.sheetName);
    if (sheetModelo) {
      const nVars = modelo.variables.length;
      if (modelo.formato === "nuevo") {
        const colRes = nVars + 5;
        sheetModelo.getRange(2, colRes + 1, 3, 1).setValues([
          [resultado.statusLabel],
          [resultado.isOptimal ? resultado.z : "-"],
          [resultado.isOptimal ? resultado.equationText : resultado.message]
        ]);
        if (resultado.isOptimal) {
          sheetModelo.getRange(3, colRes + 1).setNumberFormat("#,##0.####");
        }
      } else if (modelo.formato === "legacy") {
        const colRes = nVars + 4;
        sheetModelo.getRange(2, colRes + 1, 1, 2).setValue(
          resultado.isOptimal ? resultado.equationText : resultado.statusLabel
        );
      }
    }
  }

  // 2. Generar hoja Informe_Detallado
  let hojaInforme = ss.getSheetByName(SHEET_INFORME);
  if (hojaInforme) {
    hojaInforme.clear();
  } else {
    hojaInforme = ss.insertSheet(SHEET_INFORME);
  }

  const COLOR_NAVY = "#1a365d";
  const COLOR_BLUE = "#2b6cb0";
  const COLOR_GREEN = "#e6fffa";
  const COLOR_YELLOW = "#fefcbf";
  const COLOR_BORDER = "#cbd5e0";

  // Encabezado principal
  hojaInforme.getRange("A1:G1").merge()
    .setValue("INFORME DE RESPUESTAS Y SENSIBILIDAD (HiGHS WASM)")
    .setFontWeight("bold").setFontSize(13).setFontColor("#FFFFFF").setBackground(COLOR_NAVY);

  // Cuadro 1: Resumen
  hojaInforme.getRange("A3").setValue("1. Resumen del Modelo").setFontWeight("bold").setFontSize(11).setFontColor(COLOR_NAVY);
  hojaInforme.getRange("A4:E4")
    .setValues([["Estado", "Sentido", "Tipo", "Valor Óptimo (Z)", "Tiempo"]])
    .setBackground(COLOR_BLUE).setFontColor("#FFFFFF").setFontWeight("bold").setHorizontalAlignment("center");

  hojaInforme.getRange("A5:E5")
    .setValues([[
      resultado.statusLabel,
      modelo.sentido,
      resultado.isMilp ? "Entera Mixta (MILP)" : "Lineal Continua (LP)",
      resultado.isOptimal ? resultado.z : "-",
      (resultado.solveTimeMs || 0) + " ms"
    ]])
    .setHorizontalAlignment("center")
    .setBorder(true, true, true, true, true, true, COLOR_BORDER, SpreadsheetApp.BorderStyle.SOLID);

  if (resultado.isOptimal) {
    hojaInforme.getRange("D5").setFontWeight("bold").setBackground(COLOR_YELLOW).setNumberFormat("#,##0.####");
  } else {
    hojaInforme.getRange("A6:E6").merge()
      .setValue(resultado.message || "No se encontró una solución óptima.")
      .setBackground("#fed7d7").setFontColor("#9b2c2c").setFontWeight("bold");
    hojaInforme.autoResizeColumns(1, 7);
    ss.setActiveSheet(hojaInforme);
    return { sheetName: SHEET_INFORME };
  }

  // Cuadro 2: Variables
  hojaInforme.getRange("A7").setValue("2. Celdas de Variables").setFontWeight("bold").setFontSize(11).setFontColor(COLOR_NAVY);
  hojaInforme.getRange("A8:G8")
    .setValues([["Variable", "Tipo", "Valor Final", "Costo Reducido", "Coef. Z", "Cotas", "Estado"]])
    .setBackground(COLOR_BLUE).setFontColor("#FFFFFF").setFontWeight("bold").setHorizontalAlignment("center");

  if (resultado.variables && resultado.variables.length > 0) {
    const filasVars = resultado.variables.map(v => {
      const minStr = v.lower === null || v.lower === undefined ? "-∞" : v.lower;
      const maxStr = v.upper === null || v.upper === undefined ? "+∞" : v.upper;
      const cr = v.reducedCost === null || v.reducedCost === undefined ? "N/A (MILP)" : v.reducedCost;
      const estado = Math.abs(v.value) > 1e-7 ? "Básica (Activa)" : "No Básica";
      return [v.name, v.typeLabel, v.value, cr, v.coeff, "[" + minStr + ", " + maxStr + "]", estado];
    });

    const rangoVars = hojaInforme.getRange(9, 1, filasVars.length, 7);
    rangoVars.setValues(filasVars)
      .setHorizontalAlignment("center")
      .setBorder(true, true, true, true, true, true, COLOR_BORDER, SpreadsheetApp.BorderStyle.SOLID);
    hojaInforme.getRange(9, 3, filasVars.length, 1).setNumberFormat("#,##0.####").setFontWeight("bold");
    if (!resultado.isMilp) {
      hojaInforme.getRange(9, 4, filasVars.length, 1).setNumberFormat("#,##0.####");
    }
    hojaInforme.getRange(9, 5, filasVars.length, 1).setNumberFormat("#,##0.####");
  }

  // Cuadro 3: Restricciones
  const filaInicioRestr = 11 + (resultado.variables ? resultado.variables.length : 0);
  hojaInforme.getRange(filaInicioRestr, 1)
    .setValue("3. Restricciones y Sensibilidad")
    .setFontWeight("bold").setFontSize(11).setFontColor(COLOR_NAVY);

  hojaInforme.getRange(filaInicioRestr + 1, 1, 1, 7)
    .setValues([["Restricción", "Valor Usado (LHS)", "Signo", "Límite (RHS)", "Holgura / Excedente", "Precio Sombra", "Estado"]])
    .setBackground(COLOR_BLUE).setFontColor("#FFFFFF").setFontWeight("bold").setHorizontalAlignment("center");

  if (resultado.restricciones && resultado.restricciones.length > 0) {
    const filasRestr = resultado.restricciones.map(r => {
      const ps = r.shadowPrice === null || r.shadowPrice === undefined ? "N/A (MILP)" : r.shadowPrice;
      return [
        r.nombre,
        r.lhs,
        r.signo,
        r.rhs,
        r.slack,
        ps,
        r.isBinding ? "Vinculante (Activa)" : "No vinculante"
      ];
    });

    const rangoRestr = hojaInforme.getRange(filaInicioRestr + 2, 1, filasRestr.length, 7);
    rangoRestr.setValues(filasRestr)
      .setHorizontalAlignment("center")
      .setBorder(true, true, true, true, true, true, COLOR_BORDER, SpreadsheetApp.BorderStyle.SOLID);

    hojaInforme.getRange(filaInicioRestr + 2, 1, filasRestr.length, 1).setHorizontalAlignment("left").setFontWeight("bold");
    hojaInforme.getRange(filaInicioRestr + 2, 2, filasRestr.length, 1).setNumberFormat("#,##0.####");
    hojaInforme.getRange(filaInicioRestr + 2, 4, filasRestr.length, 2).setNumberFormat("#,##0.####");
    if (!resultado.isMilp) {
      hojaInforme.getRange(filaInicioRestr + 2, 6, filasRestr.length, 1).setNumberFormat("#,##0.####");
    }

    filasRestr.forEach((fila, i) => {
      if (fila[6] === "Vinculante (Activa)") {
        hojaInforme.getRange(filaInicioRestr + 2 + i, 1, 1, 7).setBackground(COLOR_GREEN);
      }
    });
  }

  hojaInforme.autoResizeColumns(1, 7);
  return { sheetName: SHEET_INFORME };
}

/**
 * Aplica los coeficientes/RHS modificados en el simulador What-If de vuelta a la hoja plantilla.
 */
function aplicarEscenarioEnPlantilla(modeloActualizado) {
  if (!modeloActualizado || modeloActualizado.sourceMode !== "plantilla") {
    throw new Error("Solo se puede aplicar un escenario directamente sobre una hoja de plantilla.");
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(modeloActualizado.sheetName);
  if (!sheet) {
    throw new Error("No se encontró la hoja " + modeloActualizado.sheetName);
  }

  const nVars = modeloActualizado.variables.length;
  const objCoeffs = modeloActualizado.variables.map(v => v.coeff);

  if (modeloActualizado.formato === "nuevo") {
    sheet.getRange(6, 2, 1, nVars).setValues([objCoeffs]);
    const rhsCol = modeloActualizado.restricciones.map(r => [r.rhs]);
    if (rhsCol.length > 0) {
      sheet.getRange(13, nVars + 3, rhsCol.length, 1).setValues(rhsCol);
    }
  } else if (modeloActualizado.formato === "legacy") {
    sheet.getRange(6, 1, 1, nVars).setValues([objCoeffs]);
    const rhsCol = modeloActualizado.restricciones.map(r => [r.rhs]);
    if (rhsCol.length > 0) {
      sheet.getRange(10, nVars + 2, rhsCol.length, 1).setValues(rhsCol);
    }
  }

  return { ok: true };
}

/**
 * Limpia únicamente los resultados generados sin borrar los datos del modelo.
 */
function limpiarSoloResultados() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  const sheetNuevo = ss.getSheetByName(SHEET_MODELO_NUEVO);
  if (sheetNuevo) {
    const fila5 = sheetNuevo.getRange(5, 2, 1, Math.max(1, sheetNuevo.getLastColumn() - 1)).getValues()[0];
    let nVars = 0;
    for (let i = 0; i < fila5.length; i++) {
      if (fila5[i] === "" || fila5[i] === null) break;
      nVars++;
    }
    if (nVars > 0) {
      const colRes = nVars + 5;
      sheetNuevo.getRange(2, colRes + 1, 3, 1).setValues([["Pendiente"], ["-"], ["-"]]);
    }
  }

  const sheetLegacy = ss.getSheetByName(SHEET_MODELO_LEGACY);
  if (sheetLegacy) {
    const fila5 = sheetLegacy.getRange(5, 1, 1, 50).getValues()[0];
    const nVars = fila5.filter(c => c !== "" && c !== null).length;
    if (nVars > 0) {
      const colRes = nVars + 4;
      sheetLegacy.getRange(2, colRes + 1, 1, 2).clearContent();
      sheetLegacy.getRange(4, colRes, 100, 4).clearContent();
    }
  }

  const hojaInforme = ss.getSheetByName(SHEET_INFORME);
  if (hojaInforme) {
    hojaInforme.clear();
  }
}

/* ==================== UTILIDADES INTERNAS ==================== */

function _parseNumberStrict(value, fieldLabel) {
  if (value === "" || value === null || value === undefined) return 0;
  if (typeof value === "number") {
    if (!isFinite(value)) throw new Error("Valor numérico inválido en " + fieldLabel);
    return value;
  }
  const normalized = String(value).trim().replace(",", ".");
  const parsed = Number(normalized);
  if (isNaN(parsed) || !isFinite(parsed)) {
    throw new Error("Se esperaba un número en '" + fieldLabel + "', se encontró: '" + value + "'.");
  }
  return parsed;
}

function _parseOptionalBound(value, defaultVal) {
  if (value === "" || value === null || value === undefined) return defaultVal;
  const s = String(value).trim().toLowerCase();
  if (s === "libre" || s === "free" || s === "inf" || s === "+inf" || s === "-inf" || s === "∞") {
    return null;
  }
  const parsed = Number(s.replace(",", "."));
  if (isNaN(parsed) || !isFinite(parsed)) {
    throw new Error("Cota inválida: '" + value + "'. Usa un número o deja vacío.");
  }
  return parsed;
}

function _normalizarSigno(raw, nombreRestr) {
  const s = String(raw || "").trim();
  if (s === "<=" || s === "≤" || s === "=<") return "<=";
  if (s === ">=" || s === "≥" || s === "=>") return ">=";
  if (s === "=" || s === "==") return "=";
  throw new Error("Signo inválido '" + raw + "' en la restricción '" + nombreRestr + "'. Usa <=, >= o =.");
}

function _flattenRowOrCol(values2D) {
  if (!values2D || values2D.length === 0) return [];
  if (values2D.length === 1) return values2D[0];
  if (values2D[0].length === 1) return values2D.map(r => r[0]);
  const flat = [];
  values2D.forEach(row => row.forEach(cell => flat.push(cell)));
  return flat;
}
