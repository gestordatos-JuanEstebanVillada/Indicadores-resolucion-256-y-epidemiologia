import React, { useEffect, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { useNavigate, useParams } from "react-router-dom";

import ExcelUploadPreviewModal from "../../Components/calidad/ExcelUploadPreviewModal";
import ExcelUploadSection from "../../Components/calidad/ExcelUploadSection";
import FormActions from "../../Components/calidad/FormActions";
import IndicatorInfoSection from "../../Components/calidad/IndicatorInfoSection";
import MonthlyResultsTable from "../../Components/calidad/MonthlyResultsTable";
import IaasHeader from "../../Components/Iaas/IaasHeader";
import StatusMessage from "../../Components/calidad/StatusMessage";
import toast from "react-hot-toast";
import {
  createEmptyRows,
  ENABLE_EXCEL_UPLOAD,
  months,
} from "../../utils/calidadFormConstants";
import { apiFetch } from "../../config/api";
import { canMutateModulo } from "../../utils/authRoles";
import {
  appPathModuloIndicadores,
  legacyModuloCodigoFromPath,
  urlModuloCalidad,
} from "../../utils/moduloApi";
import {
  buildPlantillaUploadSummary,
  buildTableroUploadSummary,
} from "../../utils/buildExcelUploadSummary";
import {
  calculateIndicatorValue,
  formatIndicatorDisplay,
  recalculateRowsWithIndicator,
} from "../../utils/formatIndicator";
import {
  DEFAULT_DECIMAL_PLACES,
  DEFAULT_FORMULA_FACTOR,
  buildPersistedFormula,
  parseFormulaDecimals,
  parseFormulaFactor,
  parseIndicatorFormulaConfig,
  stripFormulaDisplayText,
  syncFormulaMultiplier,
} from "../../utils/indicatorFormula";
import {
  MODULO_EPIDEMIOLOGIA,
  normalizeObservatorioForPayload,
} from "../../utils/moduleConstants";
import {
  extractYearFromFilename,
  indicadorToApiPayload,
  isIaasWorkbook,
  monthNameToNumber,
  normalizeText,
  parseIaasWorkbook,
  parseNumeric,
} from "../../utils/parseIaasExcel";
export default function IaasForm() {
  const navigate = useNavigate();
  const { moduloCodigo: moduloCodigoParam } = useParams();
  const moduloCodigo = legacyModuloCodigoFromPath(
    moduloCodigoParam || MODULO_EPIDEMIOLOGIA
  );
  const canEdit = canMutateModulo(moduloCodigo);
  const calidadUrl = urlModuloCalidad(moduloCodigo);
  const readOnly = !canEdit;
  const fileInputRef = useRef(null);

  const [indicador, setIndicador] = useState("");
  const [formula, setFormula] = useState("");
  const [meta, setMeta] = useState("");
  const [observatorio, setObservatorio] = useState("");
  const [year, setYear] = useState(new Date().getFullYear());
  const [rows, setRows] = useState(createEmptyRows());
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("");
  const [loading, setLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const indicadoresListPath = appPathModuloIndicadores(moduloCodigo);
  const [parsedIndicators, setParsedIndicators] = useState([]);
  const [uploadPreview, setUploadPreview] = useState(null);
  const [pendingUpload, setPendingUpload] = useState(null);
  const [multiplicador, setMultiplicador] = useState(DEFAULT_FORMULA_FACTOR);
  const [decimales, setDecimales] = useState(DEFAULT_DECIMAL_PLACES);

  useEffect(() => {
    if (!uploadPreview) {
      return undefined;
    }

    function handleEscape(event) {
      if (event.key === "Escape") {
        setUploadPreview(null);
        setPendingUpload(null);
      }
    }

    document.addEventListener("keydown", handleEscape);
    return () =>
      document.removeEventListener("keydown", handleEscape);
  }, [uploadPreview]);

  useEffect(() => {
    const persisted = buildPersistedFormula(formula, multiplicador, decimales);
    setRows((current) =>
      recalculateRowsWithIndicator(current, persisted, indicador, meta)
    );
  }, [formula, indicador, meta, multiplicador, decimales]);

  function handleFormulaChange(value) {
    const clean = stripFormulaDisplayText(value);
    setFormula(clean);
    setMultiplicador(parseFormulaFactor(clean));
    setDecimales(parseFormulaDecimals(value));
  }

  function handleMultiplicadorChange(nextFactor) {
    const factor = nextFactor === 1000 ? 1000 : DEFAULT_FORMULA_FACTOR;
    setMultiplicador(factor);
    setFormula((current) => syncFormulaMultiplier(current, factor));
  }

  function calculateIndicator(numerador, denominador) {
    return calculateIndicatorValue(
      numerador,
      denominador,
      formula,
      indicador,
      meta
    );
  }

  function updateRow(index, field, value) {
    setRows((current) => {
      const next = [...current];
      next[index] = {
        ...next[index],
        [field]: value === "" ? "" : Number(value),
      };
      return next;
    });
  }

  function changeValue(index, field, amount) {
    setRows((current) => {
      const next = [...current];
      const currentValue = Number(next[index][field]) || 0;
      next[index] = {
        ...next[index],
        [field]: Math.max(0, currentValue + amount),
      };
      return next;
    });
  }

  function formatIndicator(value) {
    const persisted = buildPersistedFormula(formula, multiplicador, decimales);
    return formatIndicatorDisplay(value, meta, persisted, indicador, decimales);
  }

  function applyIndicadorToForm(indicadorData) {
    setIndicador(indicadorData.nombre || "");
    const cfg = parseIndicatorFormulaConfig(indicadorData.formula || "");
    setFormula(cfg.displayFormula);
    setMultiplicador(cfg.multiplicador);
    setDecimales(cfg.decimales);
    setMeta(indicadorData.meta || "");
    setObservatorio(indicadorData.observatorio || "");

    const newRows = createEmptyRows();

    indicadorData.datosMensuales.forEach((dato) => {
      const monthNumber = monthNameToNumber(dato.mes);

      if (!monthNumber) {
        return;
      }

      const rowIndex = newRows.findIndex(
        (row) => row.month === monthNumber
      );

      if (rowIndex === -1) {
        return;
      }

      newRows[rowIndex] = {
        ...newRows[rowIndex],
        numerador: parseNumeric(dato.numerador),
        denominador: parseNumeric(dato.denominador),
      };
    });

    setRows(newRows);
  }

  function parsePlantillaExcel(data) {
    const normalize = (value) => normalizeText(value);
    const newRows = createEmptyRows();
    let rowsIgnored = 0;

    data.forEach((excelRow) => {
      const normalized = {};

      Object.entries(excelRow).forEach(([key, value]) => {
        normalized[normalize(key)] = value;
      });

      let monthValue = normalized["MES"];
      let monthNumber;

      if (typeof monthValue === "number") {
        monthNumber = monthValue;
      } else {
        monthNumber = months.find(
          (m) => normalize(m.name) === normalize(monthValue)
        )?.id;
      }

      if (!monthNumber) {
        rowsIgnored += 1;
        return;
      }

      const rowIndex = newRows.findIndex(
        (row) => row.month === monthNumber
      );

      if (rowIndex === -1) {
        rowsIgnored += 1;
        return;
      }

      newRows[rowIndex] = {
        ...newRows[rowIndex],
        numerador: parseNumeric(normalized["NUMERADOR"]),
        denominador: parseNumeric(normalized["DENOMINADOR"]),
      };
    });

    return {
      rows: newRows,
      indicador: data[0]?.["INDICADOR"] || "",
      formula: data[0]?.["FORMULA"] || "",
      meta: data[0]?.["META INSTITUCIONAL"] || "",
      observatorio: data[0]?.["OBSERVATORIO"] || "",
      year: data[0]?.["YEAR"] ? Number(data[0]["YEAR"]) : null,
      rowsIgnored,
    };
  }

  async function handleBulkSave() {
    const itemsToSave = [...parsedIndicators];

    if (!itemsToSave.length) {
      return;
    }

    setLoading(true);
    setMessage("");
    setMessageType("");

    const errors = [];
    let saved = 0;

    try {
      for (const indicadorItem of itemsToSave) {
        if (!indicadorItem.nombre?.trim()) {
          errors.push("Indicador sin nombre");
          continue;
        }

        const payload = indicadorToApiPayload(indicadorItem, { year });

        const response = await apiFetch(calidadUrl, {
          method: "POST",
          body: JSON.stringify(payload),
        });

        if (!response.ok) {
          errors.push(
            indicadorItem.nombre || "Indicador sin nombre"
          );
          continue;
        }

        saved += 1;
      }

      if (errors.length) {
        setMessage(
          `Se guardaron ${saved} de ${itemsToSave.length} indicadores. Fallaron: ${errors.slice(0, 3).join("; ")}${errors.length > 3 ? "..." : ""}`
        );
        setMessageType(saved > 0 ? "success" : "error");
      } else {
        setMessage(
          `Se guardaron correctamente ${saved} indicador(es) en la base de datos.`
        );
        setMessageType("success");
        setParsedIndicators([]);
        setIndicador("");
        setFormula("");
        setMeta("");
        setObservatorio("");
        setRows(createEmptyRows());
      }
    } catch (error) {
      console.error(error);
      setMessage(
        error.message || "Error al guardar los indicadores."
      );
      setMessageType("error");
    } finally {
      setLoading(false);
    }
  }

  function applyTableroUpload(indicadores, extractedYear) {
    if (extractedYear) {
      setYear(extractedYear);
    }

    setParsedIndicators(indicadores.map((item) => ({
      ...item,
      datosMensuales: item.datosMensuales.map((dato) => ({ ...dato })),
    })));
    applyIndicadorToForm(indicadores[0]);

    const totalMeses = indicadores.reduce(
      (sum, item) => sum + item.datosMensuales.length,
      0
    );

    if (indicadores.length === 1) {
      setMessage(
        `Excel tablero cargado: 1 indicador con ${indicadores[0].datosMensuales.length} meses.`
      );
    } else {
      setMessage(
        `Excel tablero cargado: ${indicadores.length} indicadores (${totalMeses} registros mensuales). Se muestra el primero; use "Guardar todos" para subir los ${indicadores.length} a la base de datos.`
      );
    }

    setMessageType("success");
  }

  function applyPlantillaUpload(plantilla, extractedYear) {
    setRows(plantilla.rows);
    setParsedIndicators([]);

    if (plantilla.indicador) {
      setIndicador(plantilla.indicador);
    }

    if (plantilla.formula) {
      setFormula(plantilla.formula);
    }

    if (plantilla.meta) {
      setMeta(plantilla.meta);
    }

    setObservatorio(plantilla.observatorio || "");

    if (plantilla.year) {
      setYear(plantilla.year);
    } else if (extractedYear) {
      setYear(extractedYear);
    }

    setMessage("Plantilla cargada correctamente.");
    setMessageType("success");
  }

  function handleConfirmUpload() {
    if (!pendingUpload) {
      return;
    }

    if (pendingUpload.type === "tablero") {
      applyTableroUpload(
        pendingUpload.indicadores,
        pendingUpload.extractedYear
      );
    } else {
      applyPlantillaUpload(
        pendingUpload.plantilla,
        pendingUpload.extractedYear
      );
    }

    setUploadPreview(null);
    setPendingUpload(null);
  }

  function handleCancelUpload() {
    setUploadPreview(null);
    setPendingUpload(null);
  }

  async function handleExcelUpload(event) {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    try {
      setMessage("");
      setMessageType("");
      setParsedIndicators([]);
      setUploadPreview(null);
      setPendingUpload(null);

      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const extractedYear = extractYearFromFilename(file.name);

      if (isIaasWorkbook(workbook)) {
        const { indicadores, sheetName } =
          parseIaasWorkbook(workbook);

        const summary = buildTableroUploadSummary({
          fileName: file.name,
          extractedYear,
          indicadores,
          sheetName,
        });

        setUploadPreview(summary);
        setPendingUpload({
          type: "tablero",
          indicadores,
          extractedYear,
        });

        return;
      }

      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      const data = XLSX.utils.sheet_to_json(worksheet, { defval: "" });

      if (!data.length) {
        setMessage("El archivo Excel está vacío.");
        setMessageType("error");
        return;
      }

      const plantilla = parsePlantillaExcel(data);

      const summary = buildPlantillaUploadSummary({
        fileName: file.name,
        extractedYear,
        plantilla,
        totalRows: data.length,
        rowsIgnored: plantilla.rowsIgnored,
      });

      setUploadPreview(summary);
      setPendingUpload({
        type: "plantilla",
        plantilla,
        extractedYear,
      });
    } catch (error) {
      console.error(error);
      setMessage(
        error.message || "No se pudo procesar el archivo Excel."
      );
      setMessageType("error");
    } finally {
      event.target.value = "";
    }
  }

  function downloadTemplate() {
    const template = months.map((month) => ({
      INDICADOR: indicador,
      FORMULA: formula,
      "META INSTITUCIONAL": meta,
      OBSERVATORIO: observatorio,
      YEAR: year,
      MES: month.name,
      NUMERADOR: 0,
      DENOMINADOR: 0,
    }));

    const worksheet = XLSX.utils.json_to_sheet(template);
    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      "Indicadores IAAS"
    );

    XLSX.writeFile(
      workbook,
      `plantilla_iaas_${year}.xlsx`
    );
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setMessage("");
    setMessageType("");

    try {
      const formulaPayload = buildPersistedFormula(formula, multiplicador, decimales);
      const payload = {
        indicador,
        formula: formulaPayload,
        multiplicador,
        decimales,
        meta_institucional: meta,
        observatorio: normalizeObservatorioForPayload(observatorio),
        modulo: MODULO_EPIDEMIOLOGIA,
        year,
        rows: rows.map((row) => ({
          month: row.month,
          numerador: Number(row.numerador) || 0,
          denominador: Number(row.denominador) || 0,
          indicador_valor: calculateIndicator(
            row.numerador,
            row.denominador
          ),
        })),
      };

      const response = await apiFetch(calidadUrl, {
        method: "POST",
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "No se pudo guardar la información."
        );
      }

      toast.success("Indicador creado exitosamente", { duration: 4000 });
      navigate(indicadoresListPath, { replace: true });
    } catch (error) {
      console.error(error);
      const detail =
        error.message || "Error de conexión con el servidor.";
      setMessage(detail);
      setMessageType("error");
      toast.error(detail, { duration: 5000 });
    } finally {
      setIsSubmitting(false);
    }
  }

  function resetForm() {
    setRows(createEmptyRows());
    setParsedIndicators([]);
    setUploadPreview(null);
    setPendingUpload(null);
    setMessage("");
    setMessageType("");
  }

  return (
    <div className="space-y-6">
      <ExcelUploadPreviewModal
        summary={uploadPreview}
        loading={loading}
        onConfirm={handleConfirmUpload}
        onClose={handleCancelUpload}
      />
      <IaasHeader
        year={year}
        onYearChange={setYear}
        onBack={() => navigate(indicadoresListPath)}
      />

      {readOnly ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Modo solo lectura: puede consultar el formulario, pero no cargar ni guardar datos de Epidemiología (IAAS).
        </p>
      ) : null}

      <form
        className="space-y-5"
        onSubmit={readOnly ? (e) => e.preventDefault() : handleSubmit}
      >
        {ENABLE_EXCEL_UPLOAD ? (
          <ExcelUploadSection
            fileInputRef={fileInputRef}
            onDownloadTemplate={downloadTemplate}
            onExcelUpload={handleExcelUpload}
            onBulkSave={handleBulkSave}
            parsedIndicatorsCount={parsedIndicators.length}
            loading={loading}
            readOnly={readOnly}
            uploadDescription='Digita los datos, carga la plantilla simple o el tablero oficial (hoja "INDICADORES IAAS").'
          />
        ) : null}

        <IndicatorInfoSection
          indicador={indicador}
          formula={formula}
          meta={meta}
          observatorio={observatorio}
          multiplicador={multiplicador}
          onMultiplicadorChange={handleMultiplicadorChange}
          decimales={decimales}
          onDecimalesChange={setDecimales}
          onIndicadorChange={setIndicador}
          onFormulaChange={handleFormulaChange}
          onMetaChange={setMeta}
          onObservatorioChange={setObservatorio}
          sectionSubtitle="Datos generales de indicadores IAAS (epidemiología)"
        />

        <StatusMessage
          message={message}
          messageType={messageType}
        />

        <MonthlyResultsTable
          rows={rows}
          onUpdateRow={updateRow}
          onChangeValue={changeValue}
          onResetForm={resetForm}
          calculateIndicator={calculateIndicator}
          formatIndicator={formatIndicator}
        />

        <FormActions
          loading={isSubmitting}
          readOnly={readOnly}
          onCancel={() => navigate(indicadoresListPath)}
        />
      </form>
    </div>
  );
}
