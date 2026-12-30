"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import type { SelectChangeEvent } from "@mui/material/Select";
import {
  getAllDictionaryRecords,
  getDictionaryRecords,
  saveDictionaryRecord,
} from "@/features/dictionaries/server/actions";
import { type DictionaryKind, type DictionaryRecord } from "@/features/dictionaries/types";

type DictionarySection =
  "equipment" | "unit" | "stack" | "workType" | "category" | "firmwareVersion";

const sectionOrder: DictionarySection[] = [
  "equipment",
  "unit",
  "stack",
  "workType",
  "category",
  "firmwareVersion",
];

const sectionLabels: Record<DictionarySection, string> = {
  equipment: "Обладнання",
  unit: "Підрозділи",
  stack: "Стеки",
  workType: "Типи робіт",
  category: "Категорії",
  firmwareVersion: "Версії прошивок",
};

type StackComponentDraft = {
  componentId: string;
  quantity: number;
  firmwareVersion: string;
  source: "factory" | "additional";
};

type DictionaryDraft = {
  name: string;
  nomenclatureCode: string;
  category: string;
  accountingStatus: "volunteers" | "procurement";
  trackingMode: "serialized" | "quantity";
  note: string;
  modelId: string;
  components: StackComponentDraft[];
};

const initialDraft: DictionaryDraft = {
  name: "",
  nomenclatureCode: "",
  category: "",
  accountingStatus: "volunteers",
  trackingMode: "serialized",
  note: "",
  modelId: "",
  components: [],
};

export default function DictionaryManager({ canManage }: { canManage: boolean }) {
  const [section, setSection] = useState<DictionarySection>("equipment");
  const [equipmentKind, setEquipmentKind] = useState<"component" | "uavModel">("component");
  const [allRecords, setAllRecords] = useState<Partial<Record<DictionaryKind, DictionaryRecord[]>>>(
    {},
  );
  const [draft, setDraft] = useState<DictionaryDraft>(initialDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

  const kind: DictionaryKind = section === "equipment" ? equipmentKind : section;

  const records = useMemo(() => {
    if (section === "equipment") {
      return [...(allRecords.component ?? []), ...(allRecords.uavModel ?? [])].sort((left, right) =>
        left.name.localeCompare(right.name, "uk"),
      );
    }
    return allRecords[section] ?? [];
  }, [allRecords, section]);

  useEffect(() => {
    let active = true;

    getAllDictionaryRecords()
      .then((result) => {
        if (!active) return;
        if ("error" in result) throw new Error(result.error);
        setAllRecords(result.recordsByKind);
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error ? error.message : "Не вдалося завантажити довідники.",
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const activeComponents = useMemo(
    () => (allRecords.component ?? []).filter((record) => record.active !== false),
    [allRecords.component],
  );
  const activeModels = useMemo(
    () => (allRecords.uavModel ?? []).filter((record) => record.active !== false),
    [allRecords.uavModel],
  );
  const activeCategories = useMemo(
    () => (allRecords.category ?? []).filter((record) => record.active !== false),
    [allRecords.category],
  );
  const modelNames = useMemo(
    () => new Map(activeModels.map((model) => [model.id, model.name])),
    [activeModels],
  );

  function changeSection(event: SelectChangeEvent<DictionarySection>) {
    const nextSection = event.target.value as DictionarySection;
    setSection(nextSection);
    setEditingId(null);
    setDraft(initialDraft);
    setErrorMessage("");
  }

  async function reloadKind(targetKind: DictionaryKind = kind) {
    const result = await getDictionaryRecords(targetKind);
    if (result.error || !result.records) {
      throw new Error(result.error || "Не вдалося оновити довідник.");
    }

    setAllRecords((current) => ({ ...current, [targetKind]: result.records }));
  }

  async function submitRecord(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const payload = {
        ...draft,
        kind,
        ...(editingId ? { id: editingId } : {}),
      };
      const result = await saveDictionaryRecord(payload);
      if (result.error) throw new Error(result.error);

      await reloadKind(kind);
      setDraft(initialDraft);
      setEditingId(null);
      setSuccessMessage("Запис довідника збережено.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Не вдалося зберегти запис.");
    } finally {
      setIsSaving(false);
    }
  }

  function startEditing(record: DictionaryRecord) {
    if (record.kind === "component" || record.kind === "uavModel") {
      setEquipmentKind(record.kind);
    }
    setEditingId(record.id);
    setDraft({
      name: record.name,
      nomenclatureCode: record.nomenclatureCode,
      category: record.category,
      accountingStatus: record.accountingStatus === "procurement" ? "procurement" : "volunteers",
      trackingMode: record.trackingMode ?? "serialized",
      note: record.note,
      modelId: record.modelId ?? "",
      components: (record.components ?? []).map((component) => ({
        componentId: component.componentId,
        quantity: component.quantity,
        firmwareVersion: component.firmwareVersion ?? "",
        source: component.source ?? "factory",
      })),
    });
    setSuccessMessage("");
    window.requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  async function toggleActive(record: DictionaryRecord) {
    setIsSaving(true);
    setErrorMessage("");
    try {
      const result = await saveDictionaryRecord({
        ...record,
        active: record.active === false,
      });
      if (result.error) {
        throw new Error(result.error || "Не вдалося змінити статус запису.");
      }
      await reloadKind(record.kind);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Не вдалося змінити статус запису.");
    } finally {
      setIsSaving(false);
    }
  }

  function addStackComponent() {
    setDraft((current) => ({
      ...current,
      components: [
        ...current.components,
        {
          componentId: "",
          quantity: 1,
          firmwareVersion: "",
          source: "factory",
        },
      ],
    }));
  }

  function updateStackComponent(index: number, patch: Partial<StackComponentDraft>) {
    setDraft((current) => ({
      ...current,
      components: current.components.map((component, componentIndex) =>
        componentIndex === index ? { ...component, ...patch } : component,
      ),
    }));
  }

  return (
    <Box
      component="section"
      sx={{
        width: "100%",
        maxWidth: 1600,
        mx: "auto",
        px: { xs: 2.5, md: 4, xl: 5 },
        py: { xs: 3, md: 4.5 },
      }}
    >
      <Box sx={{ display: { xs: "none", md: "block" } }}>
        <Typography
          color="primary.main"
          sx={{ mb: 1, fontSize: 10, fontWeight: 750, letterSpacing: "0.14em" }}
        >
          КАТАЛОГ ОБЛІКУ
        </Typography>
        <Typography component="h1" sx={{ fontSize: { xs: 26, sm: 34 }, fontWeight: 750 }}>
          Довідники
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
          Каталог обладнання, підрозділів, типів робіт, категорій і прошивок.
        </Typography>
      </Box>

      <Stack spacing={2.5}>
        {errorMessage && (
          <Alert severity="error" onClose={() => setErrorMessage("")}>
            {errorMessage}
          </Alert>
        )}
        {successMessage && (
          <Alert severity="success" onClose={() => setSuccessMessage("")}>
            {successMessage}
          </Alert>
        )}

        <FormControl sx={{ maxWidth: 360 }}>
          <InputLabel id="dictionary-kind-label">Довідник</InputLabel>
          <Select
            labelId="dictionary-kind-label"
            value={section}
            label="Довідник"
            onChange={changeSection}
          >
            {sectionOrder.map((dictionarySection) => (
              <MenuItem key={dictionarySection} value={dictionarySection}>
                {sectionLabels[dictionarySection]}
              </MenuItem>
            ))}
          </Select>
        </FormControl>

        {canManage && (
          <Paper
            ref={formRef}
            component="form"
            variant="outlined"
            onSubmit={submitRecord}
            sx={{ p: { xs: 2, md: 3 } }}
          >
            <Stack spacing={2}>
              <Typography sx={{ fontSize: 18, fontWeight: 700 }}>
                {editingId ? "Редагування запису" : "Новий запис"}
              </Typography>
              <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
                {section === "equipment" && (
                  <FormControl sx={{ minWidth: 220 }} disabled={Boolean(editingId)}>
                    <InputLabel id="equipment-kind-label">Тип майна</InputLabel>
                    <Select
                      labelId="equipment-kind-label"
                      value={equipmentKind}
                      label="Тип майна"
                      onChange={(event) =>
                        setEquipmentKind(event.target.value as "component" | "uavModel")
                      }
                    >
                      <MenuItem value="component">Комплектуюча</MenuItem>
                      <MenuItem value="uavModel">БпЛА</MenuItem>
                    </Select>
                  </FormControl>
                )}
                <TextField
                  label={
                    kind === "unit"
                      ? "Назва підрозділу / організації"
                      : kind === "workType"
                        ? "Назва роботи"
                        : kind === "category"
                          ? "Назва категорії (наприклад: FPV, Heavy Bomber, VTX, FC)"
                          : kind === "firmwareVersion"
                            ? "Версія прошивки (наприклад: ELRS 3.4.3)"
                            : "Назва"
                  }
                  value={draft.name}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                  required
                  fullWidth
                />
                {kind !== "unit" &&
                  kind !== "stack" &&
                  kind !== "workType" &&
                  kind !== "category" &&
                  kind !== "firmwareVersion" &&
                  (section === "equipment" && activeCategories.length > 0 ? (
                    <FormControl fullWidth>
                      <InputLabel id="component-category-label">Категорія</InputLabel>
                      <Select
                        labelId="component-category-label"
                        value={draft.category}
                        label="Категорія"
                        onChange={(event) => setDraft({ ...draft, category: event.target.value })}
                      >
                        <MenuItem value="">Без категорії</MenuItem>
                        {activeCategories.map((category) => (
                          <MenuItem key={category.id} value={category.name}>
                            {category.name}
                          </MenuItem>
                        ))}
                        {draft.category &&
                          !activeCategories.some(
                            (category) => category.name === draft.category,
                          ) && <MenuItem value={draft.category}>{draft.category}</MenuItem>}
                      </Select>
                    </FormControl>
                  ) : (
                    <TextField
                      label="Категорія"
                      value={draft.category}
                      onChange={(event) => setDraft({ ...draft, category: event.target.value })}
                      fullWidth
                    />
                  ))}
              </Stack>

              {section === "equipment" && (
                <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
                  <FormControl fullWidth>
                    <InputLabel id="equipment-accounting-label">Джерело обліку</InputLabel>
                    <Select
                      labelId="equipment-accounting-label"
                      value={draft.accountingStatus}
                      label="Джерело обліку"
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          accountingStatus: event.target.value as "volunteers" | "procurement",
                        })
                      }
                    >
                      <MenuItem value="volunteers">Волонтери</MenuItem>
                      <MenuItem value="procurement">Закупівля</MenuItem>
                    </Select>
                  </FormControl>
                  {kind === "component" && (
                    <FormControl fullWidth>
                      <InputLabel id="tracking-mode-label">Формат обліку</InputLabel>
                      <Select
                        labelId="tracking-mode-label"
                        value={draft.trackingMode}
                        label="Формат обліку"
                        onChange={(event) =>
                          setDraft({
                            ...draft,
                            trackingMode: event.target.value as "serialized" | "quantity",
                          })
                        }
                      >
                        <MenuItem value="serialized">За серійним номером</MenuItem>
                        <MenuItem value="quantity">Кількісний</MenuItem>
                      </Select>
                    </FormControl>
                  )}
                </Stack>
              )}

              {kind === "stack" && (
                <Stack spacing={1.5}>
                  <FormControl fullWidth>
                    <InputLabel id="uav-model-label">Модель БпЛА</InputLabel>
                    <Select
                      labelId="uav-model-label"
                      value={draft.modelId}
                      label="Модель БпЛА"
                      onChange={(event) => setDraft({ ...draft, modelId: event.target.value })}
                      required
                    >
                      {activeModels.map((model) => (
                        <MenuItem key={model.id} value={model.id}>
                          {model.name}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                  {draft.components.map((component, index) => (
                    <Stack
                      key={`${component.componentId}-${index}`}
                      direction={{ xs: "column", md: "row" }}
                      spacing={1}
                    >
                      <FormControl fullWidth>
                        <InputLabel id={`stack-component-${index}`}>Комплектуюча</InputLabel>
                        <Select
                          labelId={`stack-component-${index}`}
                          value={component.componentId}
                          label="Комплектуюча"
                          onChange={(event) =>
                            updateStackComponent(index, {
                              componentId: event.target.value,
                            })
                          }
                        >
                          {activeComponents.map((record) => (
                            <MenuItem key={record.id} value={record.id}>
                              {record.name}
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                      <TextField
                        label="Прошивка (за наявності)"
                        value={component.firmwareVersion}
                        onChange={(event) =>
                          updateStackComponent(index, {
                            firmwareVersion: event.target.value,
                          })
                        }
                        fullWidth
                      />
                      <FormControl sx={{ minWidth: { md: 230 } }}>
                        <InputLabel id={`stack-source-${index}`}>Призначення</InputLabel>
                        <Select
                          labelId={`stack-source-${index}`}
                          value={component.source}
                          label="Призначення"
                          onChange={(event) =>
                            updateStackComponent(index, {
                              source: event.target.value as "factory" | "additional",
                            })
                          }
                        >
                          <MenuItem value="factory">Встановлена з заводу</MenuItem>
                          <MenuItem value="additional">Додаткове обладнання</MenuItem>
                        </Select>
                      </FormControl>
                      <TextField
                        label="Кількість"
                        type="number"
                        slotProps={{
                          htmlInput: {
                            inputMode: "numeric",
                            min: 1,
                            max: 1000,
                          },
                        }}
                        value={component.quantity}
                        onChange={(event) =>
                          updateStackComponent(index, {
                            quantity: Number(event.target.value),
                          })
                        }
                        sx={{
                          width: { xs: "100%", md: 80 },
                          minWidth: { md: 80 },
                          "& input": {
                            color: "text.primary",
                            WebkitTextFillColor: "unset",
                            fontWeight: 700,
                          },
                        }}
                      />
                      <Button
                        type="button"
                        color="error"
                        onClick={() =>
                          setDraft((current) => ({
                            ...current,
                            components: current.components.filter(
                              (_, componentIndex) => componentIndex !== index,
                            ),
                          }))
                        }
                      >
                        Видалити
                      </Button>
                    </Stack>
                  ))}
                  <Button type="button" onClick={addStackComponent}>
                    Додати комплектуючу до стеку
                  </Button>
                </Stack>
              )}

              <TextField
                label="Примітка"
                value={draft.note}
                onChange={(event) => setDraft({ ...draft, note: event.target.value })}
                multiline
                minRows={2}
              />
              <Stack direction="row" spacing={1}>
                <Button type="submit" variant="contained" disabled={isSaving}>
                  {isSaving ? "Збереження…" : "Зберегти"}
                </Button>
                {editingId && (
                  <Button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setDraft(initialDraft);
                    }}
                  >
                    Скасувати
                  </Button>
                )}
              </Stack>
            </Stack>
          </Paper>
        )}

        <TableContainer
          component={Paper}
          variant="outlined"
          sx={{ maxHeight: "65vh" }}
        >
          <Table stickyHeader>
            <TableHead>
              <TableRow>
                {section === "equipment" && <TableCell>Тип</TableCell>}
                <TableCell>Назва</TableCell>
                {section === "equipment" && <TableCell>Джерело обліку</TableCell>}
                {kind !== "unit" &&
                  kind !== "workType" &&
                  kind !== "category" &&
                  kind !== "firmwareVersion" && <TableCell>Категорія / модель</TableCell>}
                {canManage && <TableCell>Дії</TableCell>}
              </TableRow>
            </TableHead>
            <TableBody>
              {records.map((record) => (
                <TableRow
                  key={record.id}
                  sx={{
                    opacity: record.active === false ? 0.55 : 1,
                    bgcolor: editingId === record.id ? "action.selected" : "transparent",
                  }}
                >
                  {section === "equipment" && (
                    <TableCell>{record.kind === "uavModel" ? "БпЛА" : "Комплектуюча"}</TableCell>
                  )}
                  <TableCell>
                    <Typography sx={{ fontWeight: 600 }}>
                      {record.name}
                      {record.active === false ? " (архів)" : ""}
                    </Typography>
                    {record.note && (
                      <Typography variant="body2" color="text.secondary">
                        {record.note}
                      </Typography>
                    )}
                  </TableCell>
                  {section === "equipment" && (
                    <TableCell>
                      {record.accountingStatus === "procurement"
                        ? "Закупівля"
                        : record.accountingStatus === "volunteers"
                          ? "Волонтери"
                          : "—"}
                    </TableCell>
                  )}
                  {kind !== "unit" &&
                    kind !== "workType" &&
                    kind !== "category" &&
                    kind !== "firmwareVersion" && (
                      <TableCell>
                        {record.kind === "stack"
                          ? modelNames.get(record.modelId ?? "") || "—"
                          : record.category || "—"}
                      </TableCell>
                    )}
                  {canManage && (
                    <TableCell>
                      <Stack direction="row" spacing={1}>
                        <Button
                          size="small"
                          variant={editingId === record.id ? "contained" : "text"}
                          onClick={() => startEditing(record)}
                        >
                          Редагувати
                        </Button>
                        <Button
                          size="small"
                          color={record.active === false ? "primary" : "error"}
                          disabled={isSaving}
                          onClick={() => void toggleActive(record)}
                        >
                          {record.active === false ? "Відновити" : "Архівувати"}
                        </Button>
                      </Stack>
                    </TableCell>
                  )}
                </TableRow>
              ))}
              {isLoading && (
                <TableRow>
                  <TableCell
                    colSpan={
                      (section === "equipment" ? 2 : 0) +
                      (canManage
                        ? kind === "unit" ||
                          kind === "workType" ||
                          kind === "category" ||
                          kind === "firmwareVersion"
                          ? 2
                          : 3
                        : kind === "unit" ||
                            kind === "workType" ||
                            kind === "category" ||
                            kind === "firmwareVersion"
                          ? 1
                          : 2)
                    }
                    align="center"
                  >
                    Завантаження…
                  </TableCell>
                </TableRow>
              )}
              {!isLoading && records.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={canManage ? (kind === "unit" ? 2 : 5) : kind === "unit" ? 1 : 4}
                    align="center"
                  >
                    У цьому довіднику поки немає записів.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Stack>
    </Box>
  );
}
