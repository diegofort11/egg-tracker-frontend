"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { useState, useEffect, useMemo, useCallback } from "react";
import { toast } from "sonner";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    Calendar as CalendarIcon,
    ChevronLeft,
    ChevronRight,
    Layers,
    Egg,
    Bird,
    Trash2,
    Plus,
    TrendingUp,
    AlertTriangle,
    PackageCheck,
    ClipboardList,
    Clock,
    CheckCircle2,
} from "lucide-react";
import { formatNumber } from "@/lib/utils";
import LoadSpin from "@/components/load-spin";

interface EggRecord {
    id: string;
    date: string;
    boxes: number;
    cartons: number;
    Extra?: number;
    N1?: number;
    N2?: number;
    N3?: number;
    N4?: number;
    brokenEggs?: number;
    lossEggs?: number;
    notes?: string | null;
    chickenId?: string | null;
    chicken?: {
        id: string;
        purchaseNumber?: number | null;
        supplier?: string | null;
        amount: number;
    } | null;
}

interface SizeBucket {
    Extra: number;
    N1: number;
    N2: number;
    N3: number;
    N4: number;
    totalBoxes: number;
}

interface StockSummaryResponse {
    month: string;
    monthlyBySize: {
        rawBoxes: number;
        produced: SizeBucket;
        purchased: SizeBucket;
        sold: SizeBucket;
        netMonth: SizeBucket;
        unclassifiedBoxes: number;
    };
    wasteSummary: {
        brokenEggs: number;
        lossEggs: number;
        totalWasteEggs: number;
        totalWasteCartons: number;
        totalWasteBoxes: number;
        totalGoodEggs: number;
        wastePercent: number;
    };
    dailyLog: Array<{
        date: string;
        rawBoxes: number;
        produced: SizeBucket;
        purchased: SizeBucket;
        sold: SizeBucket;
        netDay: SizeBucket;
        unclassifiedBoxes: number;
        goodEggs: number;
        brokenEggs: number;
        lossEggs: number;
        totalWasteEggs: number;
        wastePercent: number;
    }>;
}

const SIZES: Array<{ key: "Extra" | "N1" | "N2" | "N3" | "N4"; label: string; short: string; badgeClass: string }> = [
    { key: "Extra", label: "Extra", short: "Ex", badgeClass: "bg-amber-100 text-amber-900 border-amber-300" },
    { key: "N1", label: "N° 1", short: "N1", badgeClass: "bg-orange-100 text-orange-900 border-orange-300" },
    { key: "N2", label: "N° 2", short: "N2", badgeClass: "bg-yellow-100 text-yellow-900 border-yellow-300" },
    { key: "N3", label: "N° 3", short: "N3", badgeClass: "bg-lime-100 text-lime-900 border-lime-300" },
    { key: "N4", label: "N° 4", short: "N4", badgeClass: "bg-slate-100 text-slate-800 border-slate-300" },
];

function fmtBoxes(val: number): string {
    if (!val) return "0";
    return Number.isInteger(val) ? String(val) : Number(val.toFixed(2)).toString();
}

export default function EggLayingPage() {
    const [currentMonth, setCurrentMonth] = useState(new Date());
    const [days, setDays] = useState<(Date | null)[]>([]);
    const [eggRecords, setEggRecords] = useState<EggRecord[]>([]);
    const [stockSummary, setStockSummary] = useState<StockSummaryResponse | null>(null);
    const [chickens, setChickens] = useState<any[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [stockView, setStockView] = useState<"net" | "produced">("net");

    const activeLots = useMemo(() => {
        return chickens.filter((c) => c.hasArrived === true);
    }, [chickens]);

    const pendingLotsCount = useMemo(() => {
        return chickens.filter((c) => c.hasArrived === false).length;
    }, [chickens]);

    // Modal state for editing a day's collection
    const [open, setOpen] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [selectedDate, setSelectedDate] = useState<Date | null>(null);
    const [selectedChickenId, setSelectedChickenId] = useState<string>("");

    // Auto-select the only active lot whenever the modal is open and only 1 lot is in farm
    useEffect(() => {
        if (open && activeLots.length === 1 && !selectedChickenId) {
            setSelectedChickenId(activeLots[0].id);
        }
    }, [open, activeLots, selectedChickenId]);

    // Step 1: Total raw collected (sin clasificar)
    const [boxesInput, setBoxesInput] = useState<number | "">(0);
    const [cartonsInput, setCartonsInput] = useState<number | "">(0);

    // Step 2: Classified boxes per size
    const [sizeInputs, setSizeInputs] = useState<Record<"Extra" | "N1" | "N2" | "N3" | "N4", string>>({
        Extra: "",
        N1: "",
        N2: "",
        N3: "",
        N4: "",
    });

    // Optional split of the automatic difference: how many were broken (aprovechables/cascados) vs total loss
    const [brokenEggsInput, setBrokenEggsInput] = useState<string>("");
    const [notesInput, setNotesInput] = useState<string>("");

    const [editingRecordId, setEditingRecordId] = useState<string | null>(null);

    const formatDateKey = (d: Date): string => {
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, "0");
        const day = String(d.getDate()).padStart(2, "0");
        return `${year}-${month}-${day}`;
    };

    // Load chicken lots once
    useEffect(() => {
        const fetchChickens = async () => {
            try {
                const res = await api.get("/chickens");
                setChickens(res.data || []);
            } catch (err) {
                console.error("Error fetching chicken lots:", err);
            }
        };
        fetchChickens();
    }, []);

    // Generate calendar days for current month
    useEffect(() => {
        const year = currentMonth.getFullYear();
        const month = currentMonth.getMonth();
        const firstDay = new Date(year, month, 1);
        const lastDay = new Date(year, month + 1, 0);
        const daysInMonth = lastDay.getDate();
        const startingDayOfWeek = firstDay.getDay();

        const calDays: (Date | null)[] = [];
        for (let i = 0; i < startingDayOfWeek; i++) {
            calDays.push(null);
        }
        for (let i = 1; i <= daysInMonth; i++) {
            calDays.push(new Date(year, month, i));
        }

        setDays(calDays);
    }, [currentMonth]);

    // Fetch month egg collection data + stock summary
    const fetchEggData = useCallback(async () => {
        try {
            setIsLoading(true);
            const year = currentMonth.getFullYear();
            const month = currentMonth.getMonth() + 1;
            const [recordsRes, summaryRes] = await Promise.all([
                api.get(`/egg-laying/by-month/${year}/${month}`),
                api.get(`/egg-laying/stock-summary/${year}/${month}`),
            ]);
            setEggRecords(recordsRes.data || []);
            setStockSummary(summaryRes.data || null);
        } catch (error) {
            console.error("Failed to fetch egg data:", error);
            toast.error("Error al cargar datos de postura");
        } finally {
            setIsLoading(false);
        }
    }, [currentMonth]);

    useEffect(() => {
        fetchEggData();
    }, [fetchEggData]);

    // Group records by date string
    const recordsByDate = useMemo(() => {
        const map: { [key: string]: EggRecord[] } = {};
        for (const record of eggRecords) {
            if (!map[record.date]) {
                map[record.date] = [];
            }
            map[record.date].push(record);
        }
        return map;
    }, [eggRecords]);

    // Monthly Totals
    const monthlySummary = useMemo(() => {
        let totalBoxes = 0;
        let totalCartons = 0;
        let brokenEggs = 0;
        let lossEggs = 0;
        let classifiedBoxes = 0;

        for (const r of eggRecords) {
            totalBoxes += Number(r.boxes) || 0;
            totalCartons += Number(r.cartons) || 0;
            brokenEggs += Number(r.brokenEggs) || 0;
            lossEggs += Number(r.lossEggs) || 0;
            classifiedBoxes +=
                (Number(r.Extra) || 0) +
                (Number(r.N1) || 0) +
                (Number(r.N2) || 0) +
                (Number(r.N3) || 0) +
                (Number(r.N4) || 0);
        }

        const totalRawBoxes = totalBoxes + totalCartons / 12;
        const totalRawEggs = totalBoxes * 360 + totalCartons * 30;
        const totalWasteEggs = brokenEggs + lossEggs;
        const wasteDenom = Math.max(totalRawEggs, Math.round(classifiedBoxes * 360) + totalWasteEggs);
        const wastePercent = wasteDenom > 0 ? (totalWasteEggs / wasteDenom) * 100 : 0;
        const daysWithRecords = Object.keys(recordsByDate).length;
        const avgBoxesPerDay =
            daysWithRecords > 0 ? totalRawBoxes / daysWithRecords : 0;

        return {
            totalBoxes,
            totalCartons,
            totalRawBoxes,
            totalRawEggs,
            classifiedBoxes,
            brokenEggs,
            lossEggs,
            totalWasteEggs,
            wastePercent,
            daysWithRecords,
            avgBoxesPerDay,
        };
    }, [eggRecords, recordsByDate]);

    // Open edit dialog for a specific day
    const handleDayClick = (date: Date) => {
        const dateKey = formatDateKey(date);
        setSelectedDate(date);

        const existingList = recordsByDate[dateKey] || [];
        if (existingList.length > 0) {
            const first = existingList[0];
            setEditingRecordId(first.id);
            setBoxesInput(first.boxes);
            setCartonsInput(first.cartons);
            const isLotActive = activeLots.some((l) => l.id === first.chickenId);
            setSelectedChickenId(
                isLotActive && first.chickenId
                    ? first.chickenId
                    : activeLots.length === 1
                    ? activeLots[0].id
                    : ""
            );

            const ex = Number(first.Extra) || 0;
            const n1 = Number(first.N1) || 0;
            const n2 = Number(first.N2) || 0;
            const n3 = Number(first.N3) || 0;
            const n4 = Number(first.N4) || 0;

            setSizeInputs({
                Extra: ex ? String(ex) : "",
                N1: n1 ? String(n1) : "",
                N2: n2 ? String(n2) : "",
                N3: n3 ? String(n3) : "",
                N4: n4 ? String(n4) : "",
            });
            setBrokenEggsInput(first.brokenEggs ? String(first.brokenEggs) : "");
            setNotesInput(first.notes || "");
        } else {
            setEditingRecordId(null);
            setBoxesInput(0);
            setCartonsInput(0);
            setSizeInputs({ Extra: "", N1: "", N2: "", N3: "", N4: "" });
            setBrokenEggsInput("");
            setNotesInput("");
            setSelectedChickenId(activeLots.length > 0 ? activeLots[0].id : "");
        }

        setOpen(true);
    };

    const handleOpenByDateStr = (dateStr: string) => {
        const [y, m, d] = dateStr.split("-").map(Number);
        if (!y || !m || !d) return;
        handleDayClick(new Date(y, m - 1, d));
    };

    // Parsed classified size numbers
    const parsedSizes = useMemo(() => {
        const parse = (v: string) => {
            const n = parseFloat(v.replace(",", "."));
            return isNaN(n) || n < 0 ? 0 : n;
        };
        const Extra = parse(sizeInputs.Extra);
        const N1 = parse(sizeInputs.N1);
        const N2 = parse(sizeInputs.N2);
        const N3 = parse(sizeInputs.N3);
        const N4 = parse(sizeInputs.N4);
        const sum = Extra + N1 + N2 + N3 + N4;
        return { Extra, N1, N2, N3, N4, sum };
    }, [sizeInputs]);

    // Real-time calculation: Step 1 (Raw collected) - Step 2 (Classified) = Step 3 (Auto Loss/Broken)
    const modalTotals = useMemo(() => {
        const rawBoxesInt = boxesInput === "" ? 0 : Math.max(0, Number(boxesInput));
        const rawCartonsInt = cartonsInput === "" ? 0 : Math.max(0, Number(cartonsInput));
        const rawTotalBoxes = rawBoxesInt + rawCartonsInt / 12;
        const rawTotalEggs = rawBoxesInt * 360 + rawCartonsInt * 30;

        const classifiedTotalBoxes = parsedSizes.sum;
        const classifiedTotalEggs = Math.round(classifiedTotalBoxes * 360);
        const hasClassified = classifiedTotalBoxes > 0;

        const classifiedExceedsRaw = hasClassified && rawTotalEggs > 0 && classifiedTotalEggs > rawTotalEggs;

        // Automatic difference only when both Step 1 and Step 2 were entered
        const autoDiffEggs =
            hasClassified && rawTotalEggs > classifiedTotalEggs
                ? rawTotalEggs - classifiedTotalEggs
                : 0;
        const autoDiffBoxes = autoDiffEggs / 360;
        const autoDiffCartons = autoDiffEggs / 30;

        const brokenInputNum = Math.max(0, parseInt(brokenEggsInput, 10) || 0);
        // If autoDiffEggs exists, broken is capped or subtracted to get pure loss
        const brokenEggs = hasClassified && autoDiffEggs > 0
            ? Math.min(brokenInputNum, autoDiffEggs)
            : brokenInputNum;
        const lossEggs =
            hasClassified && autoDiffEggs > 0
                ? Math.max(0, autoDiffEggs - brokenEggs)
                : 0;

        const totalWasteEggs = hasClassified && autoDiffEggs > 0 ? autoDiffEggs : brokenEggs;
        const wasteDenom = Math.max(rawTotalEggs, classifiedTotalEggs + totalWasteEggs);
        const wastePercent = wasteDenom > 0 ? (totalWasteEggs / wasteDenom) * 100 : 0;

        return {
            rawBoxesInt,
            rawCartonsInt,
            rawTotalBoxes,
            rawTotalEggs,
            classifiedTotalBoxes,
            classifiedTotalEggs,
            hasClassified,
            classifiedExceedsRaw,
            autoDiffEggs,
            autoDiffBoxes,
            autoDiffCartons,
            brokenEggs,
            lossEggs,
            totalWasteEggs,
            wastePercent,
        };
    }, [boxesInput, cartonsInput, parsedSizes, brokenEggsInput]);

    const handleSyncRawToClassified = () => {
        const totalCartons = Math.round(parsedSizes.sum * 12);
        setBoxesInput(Math.floor(totalCartons / 12));
        setCartonsInput(totalCartons % 12);
    };

    const selectedChickenLot = useMemo(() => {
        return chickens.find((c) => c.id === selectedChickenId) || null;
    }, [chickens, selectedChickenId]);

    const estimatedLayingRate = useMemo(() => {
        if (!selectedChickenLot) return null;
        const deaths = (selectedChickenLot.deaths || []).reduce(
            (sum: number, d: any) => sum + (Number(d.amount) || 0),
            0
        );
        const alive = Math.max(0, (selectedChickenLot.amount || 0) - deaths);
        const eggsForRate = modalTotals.rawTotalEggs > 0 ? modalTotals.rawTotalEggs : modalTotals.classifiedTotalEggs;
        if (alive <= 0 || eggsForRate <= 0) return 0;
        return Math.min(100, (eggsForRate / alive) * 100);
    }, [selectedChickenLot, modalTotals.rawTotalEggs, modalTotals.classifiedTotalEggs]);

    // Save record
    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedDate) return;

        if (modalTotals.classifiedExceedsRaw) {
            toast.error("Lo clasificado no puede superar el total recolectado sin clasificar. Revisá los números o tocá 'Igualar recolectado'.");
            return;
        }

        // If user only filled Step 2 (classified) and left Step 1 at 0, automatically set raw to classified
        let finalBoxes = modalTotals.rawBoxesInt;
        let finalCartons = modalTotals.rawCartonsInt;
        if (modalTotals.rawTotalEggs === 0 && modalTotals.hasClassified) {
            const totalCartons = Math.round(parsedSizes.sum * 12);
            finalBoxes = Math.floor(totalCartons / 12);
            finalCartons = totalCartons % 12;
        }

        setIsSubmitting(true);
        try {
            const dateStr = formatDateKey(selectedDate);
            await api.post("/egg-laying", {
                ...(editingRecordId ? { id: editingRecordId } : {}),
                date: dateStr,
                boxes: finalBoxes,
                cartons: finalCartons,
                Extra: parsedSizes.Extra,
                N1: parsedSizes.N1,
                N2: parsedSizes.N2,
                N3: parsedSizes.N3,
                N4: parsedSizes.N4,
                brokenEggs: modalTotals.brokenEggs,
                lossEggs: modalTotals.lossEggs,
                notes: notesInput.trim() || undefined,
                chickenId:
                    selectedChickenId ||
                    (activeLots.length === 1 ? activeLots[0].id : undefined),
            });

            toast.success(
                modalTotals.hasClassified
                    ? "Postura y clasificación guardadas (merma calculada automáticamente)"
                    : "Postura sin clasificar guardada. Podés volver después a cargar la clasificación por número."
            );
            setOpen(false);
            fetchEggData();
        } catch (error: any) {
            console.error("Error saving egg laying:", error);
            toast.error(
                error?.response?.data?.message || "Error al guardar recolección"
            );
        } finally {
            setIsSubmitting(false);
        }
    };

    // Delete record
    const handleDelete = async () => {
        if (!editingRecordId) return;
        if (!confirm("¿Deseás eliminar el registro de recolección de este día?")) {
            return;
        }

        setIsSubmitting(true);
        try {
            await api.delete(`/egg-laying/${editingRecordId}`);
            toast.success("Registro eliminado");
            setOpen(false);
            fetchEggData();
        } catch (error) {
            console.error("Error deleting egg laying:", error);
            toast.error("Error al eliminar registro");
        } finally {
            setIsSubmitting(false);
        }
    };

    const prevMonth = () => {
        setCurrentMonth(
            new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1)
        );
    };

    const nextMonth = () => {
        setCurrentMonth(
            new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1)
        );
    };

    const goToToday = () => {
        setCurrentMonth(new Date());
    };

    const isToday = (date: Date) => {
        const today = new Date();
        return (
            date.getDate() === today.getDate() &&
            date.getMonth() === today.getMonth() &&
            date.getFullYear() === today.getFullYear()
        );
    };

    const monthNames = [
        "Enero",
        "Febrero",
        "Marzo",
        "Abril",
        "Mayo",
        "Junio",
        "Julio",
        "Agosto",
        "Septiembre",
        "Octubre",
        "Noviembre",
        "Diciembre",
    ];

    const weekDays = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

    const activeSizeBucket =
        stockView === "net"
            ? stockSummary?.monthlyBySize.netMonth
            : stockSummary?.monthlyBySize.produced;

    return (
        <div className="space-y-6 max-w-6xl mx-auto pb-12">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                    <div className="flex items-center gap-2 mb-1">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                            <Egg className="w-3 h-3 text-amber-600" />
                            Control de Postura y Stock
                        </span>
                        <span className="text-xs text-slate-400">
                            1 Cajón = 12 Bandejas (360 huevos)
                        </span>
                    </div>
                    <h1 className="text-2xl sm:text-3xl font-['Playfair_Display'] font-semibold text-slate-900">
                        Postura, Clasificación por Número y Merma
                    </h1>
                    <p className="text-xs text-slate-500 mt-0.5">
                        Cargá primero el total recolectado sin clasificar y después cuánto quedó de cada número — la diferencia se calcula sola como rotos/pérdida
                    </p>
                </div>

                <div className="flex items-center gap-2">
                    <Button
                        onClick={() => handleDayClick(new Date())}
                        className="bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-bold text-xs h-10 px-4 flex items-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer"
                    >
                        <Plus className="w-4 h-4" />
                        <span>Cargar Postura de Hoy</span>
                    </Button>
                </div>
            </div>

            {/* Monthly Productivity & Losses Metric Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white rounded-2xl border border-amber-200/90 p-4 shadow-sm relative overflow-hidden">
                    <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-400 to-orange-500" />
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1 flex items-center gap-1">
                        <Layers className="w-3.5 h-3.5 text-amber-600" />
                        Recolectado (Bruto)
                    </p>
                    <p className="text-xl sm:text-2xl font-black text-slate-900">
                        {monthlySummary.totalRawBoxes.toFixed(2)}{" "}
                        <span className="text-sm font-bold text-amber-600">cajones</span>
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                        Clasificados: <strong className="text-emerald-700">{fmtBoxes(monthlySummary.classifiedBoxes)} caj.</strong>
                        {(stockSummary?.monthlyBySize.unclassifiedBoxes ?? 0) > 0 &&
                            ` · Sin clasif.: ${fmtBoxes(stockSummary?.monthlyBySize.unclassifiedBoxes ?? 0)}`}
                    </p>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-sm">
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1 flex items-center gap-1">
                        <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                        Promedio Diario
                    </p>
                    <p className="text-xl sm:text-2xl font-black text-emerald-700">
                        {monthlySummary.avgBoxesPerDay.toFixed(2)}{" "}
                        <span className="text-xs font-medium text-slate-400">caj. / día</span>
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                        En {monthlySummary.daysWithRecords} días con recolección
                    </p>
                </div>

                {/* Huevos Rotos y Pérdida Card */}
                <div className="bg-white rounded-2xl border border-rose-200/90 p-4 shadow-sm relative overflow-hidden">
                    <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-rose-400 to-red-500" />
                    <div className="flex items-center justify-between mb-1">
                        <p className="text-xs font-semibold text-rose-600 uppercase tracking-wider flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                            Rotos y Pérdida
                        </p>
                        {monthlySummary.totalWasteEggs > 0 && (
                            <span className="text-[10px] font-extrabold bg-rose-50 text-rose-700 border border-rose-200 px-1.5 py-0.5 rounded-md">
                                {monthlySummary.wastePercent.toFixed(1)}%
                            </span>
                        )}
                    </div>
                    <p className="text-xl sm:text-2xl font-black text-rose-600">
                        {formatNumber(monthlySummary.totalWasteEggs)}{" "}
                        <span className="text-xs font-semibold text-rose-400">huevos</span>
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                        {monthlySummary.totalWasteEggs > 0
                            ? `${(monthlySummary.totalWasteEggs / 30).toFixed(1)} bandejas (${(monthlySummary.totalWasteEggs / 360).toFixed(2)} caj.)`
                            : "Diferencia entre bruto y clasificado"}
                    </p>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-sm">
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1 flex items-center gap-1">
                        <Bird className="w-3.5 h-3.5 text-amber-600" />
                        Lotes en Granja
                    </p>
                    <p className="text-xl sm:text-2xl font-black text-slate-900">
                        {activeLots.length}{" "}
                        <span className="text-xs font-medium text-slate-400">
                            {activeLots.length === 1 ? "lote activo" : "lotes activos"}
                        </span>
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                        {activeLots[0]?.supplier ? activeLots[0].supplier : "Plantel productivo"}
                    </p>
                </div>
            </div>

            {/* Stock de Cajones por Número (Extra, N1, N2, N3, N4) */}
            <div className="bg-white rounded-2xl border border-amber-200/90 p-5 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                    <div>
                        <div className="flex items-center gap-2">
                            <PackageCheck className="w-4 h-4 text-amber-600" />
                            <h2 className="text-base sm:text-lg font-bold text-slate-900">
                                Stock de Cajones por Número — {monthNames[currentMonth.getMonth()]}{" "}
                                {currentMonth.getFullYear()}
                            </h2>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                            {stockView === "net"
                                ? "Balance del mes por tamaño: Clasificados + Compras de huevos − Ventas realizadas"
                                : "Total de cajones buenos clasificados de tu granja en este mes"}
                        </p>
                    </div>

                    <div className="inline-flex p-1 bg-slate-100 rounded-xl border border-slate-200 text-xs self-start sm:self-auto">
                        <button
                            type="button"
                            onClick={() => setStockView("net")}
                            className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                                stockView === "net"
                                    ? "bg-white text-slate-900 shadow-2xs"
                                    : "text-slate-600 hover:text-slate-900"
                            }`}
                        >
                            Stock Neto (Entradas − Ventas)
                        </button>
                        <button
                            type="button"
                            onClick={() => setStockView("produced")}
                            className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                                stockView === "produced"
                                    ? "bg-amber-500 text-white shadow-2xs"
                                    : "text-slate-600 hover:text-slate-900"
                            }`}
                        >
                            Solo Clasificado Propio
                        </button>
                    </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    {SIZES.map((s) => {
                        const mainVal = activeSizeBucket?.[s.key] ?? 0;
                        const prodVal = stockSummary?.monthlyBySize.produced[s.key] ?? 0;
                        const purchVal = stockSummary?.monthlyBySize.purchased[s.key] ?? 0;
                        const soldVal = stockSummary?.monthlyBySize.sold[s.key] ?? 0;
                        const isNeg = stockView === "net" && mainVal < 0;

                        return (
                            <div
                                key={s.key}
                                className="rounded-xl border border-slate-200/90 bg-slate-50/50 p-3 flex flex-col justify-between gap-2"
                            >
                                <div className="flex items-center justify-between">
                                    <span
                                        className={`text-[11px] font-extrabold px-2 py-0.5 rounded-md border ${s.badgeClass}`}
                                    >
                                        {s.label}
                                    </span>
                                    <span className="text-[10px] font-semibold text-slate-400">caj.</span>
                                </div>
                                <p
                                    className={`text-xl font-black ${
                                        isNeg
                                            ? "text-rose-600"
                                            : mainVal > 0
                                            ? "text-slate-900"
                                            : "text-slate-400"
                                    }`}
                                >
                                    {mainVal > 0 && stockView === "net" ? "+" : ""}
                                    {fmtBoxes(mainVal)}
                                </p>
                                <div className="text-[10px] text-slate-500 space-y-0.5 pt-1 border-t border-slate-200/70">
                                    <div className="flex justify-between">
                                        <span>Clasif.:</span>
                                        <span className="font-bold text-amber-800">{fmtBoxes(prodVal)}</span>
                                    </div>
                                    {purchVal > 0 && (
                                        <div className="flex justify-between">
                                            <span>Compra:</span>
                                            <span className="font-bold text-slate-700">{fmtBoxes(purchVal)}</span>
                                        </div>
                                    )}
                                    <div className="flex justify-between">
                                        <span>Ventas:</span>
                                        <span className="font-bold text-emerald-700">{fmtBoxes(soldVal)}</span>
                                    </div>
                                </div>
                            </div>
                        );
                    })}

                    {/* Total Cajones */}
                    <div className="rounded-xl border-2 border-amber-300 bg-gradient-to-br from-amber-50 to-orange-50/60 p-3 flex flex-col justify-between gap-2">
                        <div className="flex items-center justify-between">
                            <span className="text-[11px] font-extrabold uppercase text-amber-900">
                                Total
                            </span>
                            <Layers className="w-3.5 h-3.5 text-amber-600" />
                        </div>
                        <p
                            className={`text-xl font-black ${
                                (activeSizeBucket?.totalBoxes ?? 0) < 0
                                    ? "text-rose-600"
                                    : "text-amber-950"
                            }`}
                        >
                            {fmtBoxes(activeSizeBucket?.totalBoxes ?? 0)}
                            <span className="text-xs font-bold text-amber-700 ml-1">caj.</span>
                        </p>
                        <div className="text-[10px] text-amber-900/80 space-y-0.5 pt-1 border-t border-amber-200/80">
                            <div className="flex justify-between">
                                <span>Clasificados:</span>
                                <span className="font-bold">
                                    {fmtBoxes(stockSummary?.monthlyBySize.produced.totalBoxes ?? 0)}
                                </span>
                            </div>
                            {(stockSummary?.monthlyBySize.unclassifiedBoxes ?? 0) > 0 && (
                                <div className="flex justify-between text-amber-800">
                                    <span>Pend. clasif.:</span>
                                    <span className="font-bold">
                                        {fmtBoxes(stockSummary?.monthlyBySize.unclassifiedBoxes ?? 0)}
                                    </span>
                                </div>
                            )}
                            <div className="flex justify-between">
                                <span>Vendidos:</span>
                                <span className="font-bold text-emerald-800">
                                    {fmtBoxes(stockSummary?.monthlyBySize.sold.totalBoxes ?? 0)}
                                </span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Calendar Card */}
            <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-sm space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                        <h2 className="text-xl sm:text-2xl font-['Playfair_Display'] font-bold text-slate-900 capitalize">
                            {monthNames[currentMonth.getMonth()]}{" "}
                            <span className="font-sans text-amber-600 font-bold">
                                {currentMonth.getFullYear()}
                            </span>
                        </h2>
                    </div>

                    <div className="flex items-center gap-1.5 self-end sm:self-auto">
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={goToToday}
                            className="h-8 px-2.5 text-xs font-semibold text-slate-600 border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                        >
                            Mes Actual
                        </Button>
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={prevMonth}
                            className="h-8 w-8 p-0 text-slate-600 border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                            title="Mes anterior"
                        >
                            <ChevronLeft className="w-4 h-4" />
                        </Button>
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={nextMonth}
                            className="h-8 w-8 p-0 text-slate-600 border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                            title="Mes siguiente"
                        >
                            <ChevronRight className="w-4 h-4" />
                        </Button>
                    </div>
                </div>

                {isLoading ? (
                    <div className="py-16 text-center">
                        <LoadSpin />
                    </div>
                ) : (
                    <>
                        <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center text-xs font-bold uppercase tracking-wider text-slate-400">
                            {weekDays.map((w, idx) => (
                                <div
                                    key={w}
                                    className={`py-1.5 ${
                                        idx === 0 || idx === 6 ? "text-amber-700/80" : ""
                                    }`}
                                >
                                    {w}
                                </div>
                            ))}
                        </div>

                        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                            {days.map((date, index) => {
                                if (!date) {
                                    return (
                                        <div
                                            key={`empty-${index}`}
                                            className="min-h-[100px] sm:min-h-[120px] rounded-xl bg-slate-50/40 border border-transparent"
                                        />
                                    );
                                }

                                const dateKey = formatDateKey(date);
                                const records = recordsByDate[dateKey] || [];
                                const hasData = records.length > 0;

                                const dayBoxes = records.reduce(
                                    (sum, r) => sum + (Number(r.boxes) || 0),
                                    0
                                );
                                const dayCartons = records.reduce(
                                    (sum, r) => sum + (Number(r.cartons) || 0),
                                    0
                                );
                                const dayWaste = records.reduce(
                                    (sum, r) =>
                                        sum + (Number(r.brokenEggs) || 0) + (Number(r.lossEggs) || 0),
                                    0
                                );
                                const daySizes = {
                                    Extra: records.reduce((s, r) => s + (Number(r.Extra) || 0), 0),
                                    N1: records.reduce((s, r) => s + (Number(r.N1) || 0), 0),
                                    N2: records.reduce((s, r) => s + (Number(r.N2) || 0), 0),
                                    N3: records.reduce((s, r) => s + (Number(r.N3) || 0), 0),
                                    N4: records.reduce((s, r) => s + (Number(r.N4) || 0), 0),
                                };
                                const sizeChips = SIZES.filter((s) => daySizes[s.key] > 0);
                                const isPendingClassification = hasData && sizeChips.length === 0;
                                const dayEquivalentBoxes = dayBoxes + dayCartons / 12;
                                const isCurrentDay = isToday(date);

                                return (
                                    <button
                                        key={dateKey}
                                        type="button"
                                        onClick={() => handleDayClick(date)}
                                        className={`group relative min-h-[100px] sm:min-h-[120px] p-1.5 sm:p-2 rounded-xl text-left transition-all duration-200 flex flex-col justify-between border cursor-pointer hover:shadow-md hover:-translate-y-0.5 ${
                                            isCurrentDay
                                                ? "bg-amber-50/70 border-amber-400 ring-2 ring-amber-400/30"
                                                : hasData
                                                ? "bg-white border-amber-200/90 shadow-2xs hover:border-amber-400"
                                                : "bg-slate-50/60 border-slate-200/70 hover:bg-white hover:border-slate-300"
                                        }`}
                                    >
                                        <div className="flex items-center justify-between w-full">
                                            <span
                                                className={`text-xs font-bold rounded-md px-1.5 py-0.5 ${
                                                    isCurrentDay
                                                        ? "bg-amber-500 text-white shadow-2xs"
                                                        : hasData
                                                        ? "text-slate-900 bg-amber-100/70"
                                                        : "text-slate-500 group-hover:text-slate-900"
                                                }`}
                                            >
                                                {date.getDate()}
                                            </span>

                                            {hasData && (
                                                <span
                                                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                                        isPendingClassification
                                                            ? "bg-amber-500"
                                                            : "bg-emerald-500"
                                                    }`}
                                                    title={
                                                        isPendingClassification
                                                            ? "Pendiente de clasificar por número"
                                                            : "Clasificado"
                                                    }
                                                />
                                            )}
                                        </div>

                                        {hasData ? (
                                            <div className="space-y-1 w-full pt-1">
                                                <div className="bg-amber-50/80 border border-amber-200/60 rounded-lg px-1 py-0.5 text-center">
                                                    <span className="text-xs sm:text-sm font-black text-amber-950 block leading-tight">
                                                        {fmtBoxes(dayEquivalentBoxes)}{" "}
                                                        <span className="text-[10px] font-bold text-amber-700">
                                                            caj.
                                                        </span>
                                                    </span>
                                                    <span className="text-[9px] font-semibold text-slate-500 block leading-tight">
                                                        {dayBoxes}c · {dayCartons}b
                                                    </span>
                                                </div>

                                                {isPendingClassification ? (
                                                    <div className="truncate text-[9px] font-bold text-amber-800 bg-amber-100/80 border border-amber-200 rounded px-1 py-0.5 text-center">
                                                        Sin clasificar
                                                    </div>
                                                ) : (
                                                    <div className="hidden sm:flex flex-wrap gap-0.5 justify-center">
                                                        {sizeChips.slice(0, 3).map((s) => (
                                                            <span
                                                                key={s.key}
                                                                className="text-[8px] font-bold px-1 rounded bg-slate-100 text-slate-700 border border-slate-200/80"
                                                            >
                                                                {s.short}:{fmtBoxes(daySizes[s.key])}
                                                            </span>
                                                        ))}
                                                        {sizeChips.length > 3 && (
                                                            <span className="text-[8px] font-bold text-slate-400">
                                                                +{sizeChips.length - 3}
                                                            </span>
                                                        )}
                                                    </div>
                                                )}

                                                {dayWaste > 0 && (
                                                    <div className="truncate text-[9px] font-bold text-rose-700 bg-rose-50 border border-rose-200/80 rounded px-1 py-0.5 text-center">
                                                        ⚠ {dayWaste} merma
                                                    </div>
                                                )}
                                            </div>
                                        ) : (
                                            <div className="flex items-center justify-center py-2 text-slate-300 group-hover:text-amber-500 transition-colors">
                                                <Plus className="w-4 h-4 opacity-0 group-hover:opacity-100 transition-opacity" />
                                            </div>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </>
                )}
            </div>

            {/* Daily Stock & Losses Table */}
            <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div>
                        <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                            <ClipboardList className="w-4 h-4 text-amber-600" />
                            <span>Registro Diario de Stock por Número y Pérdidas</span>
                        </h2>
                        <p className="text-xs text-slate-500">
                            Hacé clic en cualquier día para cargar o completar la clasificación por número
                        </p>
                    </div>
                </div>

                {!stockSummary || stockSummary.dailyLog.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400">
                        Todavía no hay registros de postura, compras ni ventas en {monthNames[currentMonth.getMonth()]}.
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs border-collapse">
                            <thead>
                                <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500 bg-slate-50/80">
                                    <th className="text-left py-2.5 px-3 font-bold rounded-tl-xl">Fecha</th>
                                    <th className="text-right py-2.5 px-2 font-bold text-slate-700">Bruto</th>
                                    <th className="text-center py-2.5 px-2 font-bold">Extra</th>
                                    <th className="text-center py-2.5 px-2 font-bold">N° 1</th>
                                    <th className="text-center py-2.5 px-2 font-bold">N° 2</th>
                                    <th className="text-center py-2.5 px-2 font-bold">N° 3</th>
                                    <th className="text-center py-2.5 px-2 font-bold">N° 4</th>
                                    <th className="text-right py-2.5 px-2 font-bold text-amber-800">Clasif.</th>
                                    <th className="text-right py-2.5 px-2 font-bold text-emerald-700">Vendidos</th>
                                    <th className="text-right py-2.5 px-2 font-bold text-slate-800">Stock Día</th>
                                    <th className="text-right py-2.5 px-2 font-bold text-rose-600">Merma</th>
                                    <th className="text-right py-2.5 px-3 font-bold text-rose-700 rounded-tr-xl">%</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {stockSummary.dailyLog.map((row) => {
                                    const [, m, d] = row.date.split("-");
                                    const bucketToDisplay =
                                        stockView === "net" ? row.netDay : row.produced;
                                    const isUnclassified =
                                        row.rawBoxes > 0 && row.produced.totalBoxes === 0;

                                    return (
                                        <tr
                                            key={row.date}
                                            onClick={() => handleOpenByDateStr(row.date)}
                                            className="hover:bg-amber-50/50 transition-colors cursor-pointer"
                                        >
                                            <td className="py-2.5 px-3 font-bold text-slate-800 whitespace-nowrap">
                                                {d}/{m}
                                            </td>
                                            <td className="py-2.5 px-2 text-right font-semibold text-slate-700 whitespace-nowrap">
                                                {row.rawBoxes > 0 ? `${fmtBoxes(row.rawBoxes)} c.` : "—"}
                                            </td>
                                            {SIZES.map((s) => {
                                                const v = bucketToDisplay[s.key];
                                                return (
                                                    <td
                                                        key={s.key}
                                                        className={`py-2.5 px-2 text-center font-semibold ${
                                                            v < 0
                                                                ? "text-rose-600"
                                                                : v > 0
                                                                ? "text-slate-900"
                                                                : "text-slate-300"
                                                        }`}
                                                    >
                                                        {v !== 0 ? fmtBoxes(v) : "—"}
                                                    </td>
                                                );
                                            })}
                                            <td className="py-2.5 px-2 text-right font-bold whitespace-nowrap">
                                                {isUnclassified ? (
                                                    <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded">
                                                        Pendiente
                                                    </span>
                                                ) : row.produced.totalBoxes > 0 ? (
                                                    <span className="text-amber-800">
                                                        {fmtBoxes(row.produced.totalBoxes)} c.
                                                    </span>
                                                ) : (
                                                    "—"
                                                )}
                                            </td>
                                            <td className="py-2.5 px-2 text-right font-bold text-emerald-700 whitespace-nowrap">
                                                {row.sold.totalBoxes > 0 ? `${fmtBoxes(row.sold.totalBoxes)} c.` : "—"}
                                            </td>
                                            <td
                                                className={`py-2.5 px-2 text-right font-extrabold whitespace-nowrap ${
                                                    row.netDay.totalBoxes < 0
                                                        ? "text-rose-600"
                                                        : row.netDay.totalBoxes > 0
                                                        ? "text-slate-900"
                                                        : "text-slate-400"
                                                }`}
                                            >
                                                {row.netDay.totalBoxes > 0 ? "+" : ""}
                                                {fmtBoxes(row.netDay.totalBoxes)} c.
                                            </td>
                                            <td className="py-2.5 px-2 text-right font-semibold text-rose-600 whitespace-nowrap">
                                                {row.totalWasteEggs > 0
                                                    ? `${formatNumber(row.totalWasteEggs)} h.`
                                                    : "—"}
                                            </td>
                                            <td className="py-2.5 px-3 text-right font-bold">
                                                {row.totalWasteEggs > 0 ? (
                                                    <span className="bg-rose-50 text-rose-700 border border-rose-200 px-1.5 py-0.5 rounded-md">
                                                        {row.wastePercent.toFixed(1)}%
                                                    </span>
                                                ) : (
                                                    <span className="text-slate-300">—</span>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Modal: 2-Step Collection -> Classification -> Auto Loss Diff */}
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xl text-slate-900 sm:max-w-lg max-h-[90vh] overflow-y-auto">
                    <DialogHeader className="space-y-1 pb-3 border-b border-slate-100">
                        <div className="flex items-center gap-1.5">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
                                Postura Diaria y Clasificación
                            </span>
                        </div>
                        <DialogTitle className="text-xl font-['Playfair_Display'] font-semibold text-slate-900 flex items-center gap-2">
                            <CalendarIcon className="w-5 h-5 text-amber-600" />
                            <span className="capitalize">
                                {selectedDate
                                    ? selectedDate.toLocaleDateString("es-AR", {
                                          weekday: "long",
                                          day: "numeric",
                                          month: "long",
                                          year: "numeric",
                                      })
                                    : "Seleccionar Día"}
                            </span>
                        </DialogTitle>
                        <p className="text-xs text-slate-500">
                            1° cargá el total recolectado sin clasificar · 2° cargá cuánto quedó clasificado por número → la diferencia sale sola como rotos/pérdida
                        </p>
                    </DialogHeader>

                    <form onSubmit={handleSave} className="space-y-4 pt-2">
                        {/* Lote de Gallinas */}
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold text-slate-700 flex items-center justify-between">
                                <span className="flex items-center gap-1.5">
                                    <Bird className="w-3.5 h-3.5 text-amber-600" />
                                    Lote de Gallinas Correspondiente
                                </span>
                                {activeLots.length === 1 ? (
                                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                                        ✓ Predeterminado
                                    </span>
                                ) : (
                                    <span className="text-[11px] font-normal text-slate-400">
                                        (Opcional)
                                    </span>
                                )}
                            </label>

                            {activeLots.length === 0 ? (
                                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800">
                                    {chickens.length > 0
                                        ? "Los lotes registrados aún no llegaron a la granja ('Por llegar'). Podés cargar igual la postura general."
                                        : "No tenés lotes de gallinas creados aún. Podés cargar igual la recolección general."}
                                </div>
                            ) : activeLots.length === 1 ? (
                                <div className="w-full h-10 px-3 border border-emerald-300 rounded-xl bg-emerald-50/50 text-xs font-bold text-slate-800 flex items-center justify-between">
                                    <span className="truncate flex items-center gap-1.5">
                                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                        {activeLots[0].purchaseNumber ? `Lote N° ${activeLots[0].purchaseNumber} - ` : ""}
                                        {activeLots[0].supplier ? `${activeLots[0].supplier} - ` : ""}
                                        {formatNumber(activeLots[0].amount)} aves en granja
                                    </span>
                                </div>
                            ) : (
                                <select
                                    value={selectedChickenId}
                                    onChange={(e) => setSelectedChickenId(e.target.value)}
                                    className="w-full h-10 px-3 border border-slate-200 rounded-xl bg-slate-50/60 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                                >
                                    <option value="">Seleccionar lote (opcional / general)...</option>
                                    {activeLots.map((lot) => (
                                        <option key={lot.id} value={lot.id}>
                                            {lot.purchaseNumber ? `Lote N° ${lot.purchaseNumber} - ` : ""}
                                            {lot.supplier ? `${lot.supplier} - ` : ""}
                                            {formatNumber(lot.amount)} aves en granja
                                        </option>
                                    ))}
                                </select>
                            )}
                            {pendingLotsCount > 0 && (
                                <p className="text-[10px] text-amber-700 font-medium">
                                    ⏳ {pendingLotsCount} {pendingLotsCount === 1 ? "lote 'Por llegar' oculto" : "lotes 'Por llegar' ocultos"} hasta que ingresen a la granja.
                                </p>
                            )}
                        </div>

                        {/* PASO 1: Postura Total Recolectada (Sin clasificar / Bruto) */}
                        <div className="bg-slate-50/80 border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                                    <span className="w-5 h-5 rounded-full bg-amber-500 text-white text-[11px] font-black flex items-center justify-center">
                                        1
                                    </span>
                                    Postura Recolectada (Sin Clasificar)
                                </span>
                                <span className="text-[11px] font-bold text-amber-800">
                                    {modalTotals.rawTotalBoxes.toFixed(2)} caj. ({formatNumber(modalTotals.rawTotalEggs)} h.)
                                </span>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold text-slate-700 block">
                                        Cajones Enteros
                                    </label>
                                    <Input
                                        type="number"
                                        min="0"
                                        step="1"
                                        value={boxesInput}
                                        onChange={(e) =>
                                            setBoxesInput(
                                                e.target.value === "" ? "" : parseInt(e.target.value) || 0
                                            )
                                        }
                                        placeholder="0"
                                        className="h-11 bg-white border-2 border-amber-300 text-slate-900 font-black text-lg rounded-xl px-3 text-center focus:border-amber-500"
                                    />
                                    <span className="text-[10px] text-slate-400 block text-center">
                                        = 12 bandejas c/u
                                    </span>
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold text-slate-700 block">
                                        Bandejas (Maples)
                                    </label>
                                    <Input
                                        type="number"
                                        min="0"
                                        max="11"
                                        step="1"
                                        value={cartonsInput}
                                        onChange={(e) =>
                                            setCartonsInput(
                                                e.target.value === "" ? "" : parseInt(e.target.value) || 0
                                            )
                                        }
                                        placeholder="0"
                                        className="h-11 bg-white border-2 border-amber-300 text-slate-900 font-black text-lg rounded-xl px-3 text-center focus:border-amber-500"
                                    />
                                    <span className="text-[10px] text-slate-400 block text-center">
                                        = 30 huevos c/u
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* PASO 2: Clasificación por Número (Cuánto quedó clasificado bueno) */}
                        <div className="bg-emerald-50/40 border border-emerald-200/90 rounded-xl p-3.5 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-extrabold text-emerald-950 flex items-center gap-1.5">
                                    <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[11px] font-black flex items-center justify-center">
                                        2
                                    </span>
                                    Clasificado por Número (Stock Bueno)
                                </span>
                                <span className="text-[11px] font-bold text-emerald-800">
                                    {modalTotals.classifiedTotalBoxes.toFixed(2)} caj.
                                </span>
                            </div>

                            <p className="text-[11px] text-slate-500">
                                Podés cargarlo después de clasificar (en cajones, ej: <code>1.5</code> o <code>0.25</code>). Si todavía no clasificaste, dejalo vacío y guardá el Paso 1.
                            </p>

                            <div className="grid grid-cols-5 gap-2">
                                {SIZES.map((s) => (
                                    <div key={s.key} className="space-y-1 text-center">
                                        <label className="text-[11px] font-extrabold text-slate-700 block">
                                            {s.label}
                                        </label>
                                        <Input
                                            type="number"
                                            min="0"
                                            step="0.25"
                                            value={sizeInputs[s.key]}
                                            onChange={(e) =>
                                                setSizeInputs((prev) => ({
                                                    ...prev,
                                                    [s.key]: e.target.value,
                                                }))
                                            }
                                            placeholder="0"
                                            className="h-10 bg-white border border-emerald-300 text-slate-900 font-black text-sm rounded-xl px-1 text-center focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                                        />
                                        <span className="text-[9px] text-slate-400 block">caj.</span>
                                    </div>
                                ))}
                            </div>

                            {modalTotals.classifiedExceedsRaw && (
                                <div className="bg-amber-100/90 border border-amber-300 rounded-lg p-2.5 flex items-center justify-between gap-2 text-[11px] text-amber-950">
                                    <span className="font-semibold">
                                        Lo clasificado ({modalTotals.classifiedTotalBoxes.toFixed(2)} caj.) supera lo recolectado ({modalTotals.rawTotalBoxes.toFixed(2)} caj.).
                                    </span>
                                    <button
                                        type="button"
                                        onClick={handleSyncRawToClassified}
                                        className="px-2 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10px] shrink-0 cursor-pointer"
                                    >
                                        Igualar Paso 1
                                    </button>
                                </div>
                            )}
                        </div>

                        {/* PASO 3: Diferencia Automática (Rotos y Pérdida) */}
                        {modalTotals.hasClassified && !modalTotals.classifiedExceedsRaw ? (
                            <div
                                className={`rounded-xl border p-3.5 space-y-2.5 ${
                                    modalTotals.autoDiffEggs > 0
                                        ? "bg-rose-50/80 border-rose-200"
                                        : "bg-emerald-50/70 border-emerald-200"
                                }`}
                            >
                                <div className="flex items-center justify-between">
                                    <span
                                        className={`text-xs font-extrabold flex items-center gap-1.5 ${
                                            modalTotals.autoDiffEggs > 0
                                                ? "text-rose-900"
                                                : "text-emerald-900"
                                        }`}
                                    >
                                        {modalTotals.autoDiffEggs > 0 ? (
                                            <AlertTriangle className="w-4 h-4 text-rose-600" />
                                        ) : (
                                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                                        )}
                                        Diferencia Automática (Rotos / Pérdida)
                                    </span>
                                    <span
                                        className={`text-xs font-black px-2 py-0.5 rounded-md ${
                                            modalTotals.autoDiffEggs > 0
                                                ? "bg-rose-100 text-rose-800"
                                                : "bg-emerald-100 text-emerald-800"
                                        }`}
                                    >
                                        {modalTotals.wastePercent.toFixed(1)}% merma
                                    </span>
                                </div>

                                {modalTotals.autoDiffEggs > 0 ? (
                                    <>
                                        <div className="bg-white/90 rounded-lg border border-rose-200/80 p-2.5 flex items-center justify-between">
                                            <div>
                                                <p className="text-base font-black text-rose-700">
                                                    {formatNumber(modalTotals.autoDiffEggs)} huevos de diferencia
                                                </p>
                                                <p className="text-[11px] text-slate-600">
                                                    Equivale a <strong>{modalTotals.autoDiffCartons.toFixed(1)} bandejas</strong> ({modalTotals.autoDiffBoxes.toFixed(2)} cajones)
                                                </p>
                                            </div>
                                        </div>

                                        {/* Optional detail: split into broken vs total discard */}
                                        <div className="grid grid-cols-2 gap-2.5 pt-1">
                                            <div className="space-y-1">
                                                <label className="text-[10px] font-bold text-rose-800 block">
                                                    De esos, ¿cuántos rotos/cascados? (opc.)
                                                </label>
                                                <Input
                                                    type="number"
                                                    min="0"
                                                    max={modalTotals.autoDiffEggs}
                                                    step="1"
                                                    value={brokenEggsInput}
                                                    onChange={(e) => setBrokenEggsInput(e.target.value)}
                                                    placeholder="0"
                                                    className="h-9 bg-white border border-rose-300 text-slate-900 font-bold text-xs rounded-lg px-2.5 text-center"
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-[10px] font-bold text-rose-800 block">
                                                    Pérdida / Descarte restante:
                                                </label>
                                                <div className="h-9 bg-rose-100/70 border border-rose-200 rounded-lg flex items-center justify-center text-xs font-extrabold text-rose-900">
                                                    {formatNumber(modalTotals.lossEggs)} huevos
                                                </div>
                                            </div>
                                        </div>
                                    </>
                                ) : (
                                    <p className="text-xs text-emerald-800 font-medium">
                                        Sin pérdida: el 100% de lo recolectado quedó clasificado como bueno.
                                    </p>
                                )}

                                <Input
                                    type="text"
                                    value={notesInput}
                                    onChange={(e) => setNotesInput(e.target.value)}
                                    placeholder="Nota opcional (ej: se cayó 1 maple, cáscara fina...)"
                                    className="h-9 bg-white border border-slate-200 text-slate-800 text-xs rounded-xl px-3"
                                />
                            </div>
                        ) : (
                            <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3 flex items-start gap-2 text-xs text-amber-900">
                                <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                <div>
                                    <p className="font-bold">Pendiente de clasificación</p>
                                    <p className="text-[11px] text-amber-800">
                                        Podés guardar ahora la postura sin clasificar. Cuando cargues el Paso 2 con los cajones por número, la pérdida y huevos rotos se calcularán automáticamente por diferencia.
                                    </p>
                                </div>
                            </div>
                        )}

                        {estimatedLayingRate !== null && (
                            <div className="flex justify-between items-center text-xs bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
                                <span className="font-semibold text-slate-700">
                                    % Postura Estimado del Lote (sobre bruto):
                                </span>
                                <span className="font-black text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-md">
                                    {estimatedLayingRate.toFixed(1)}%
                                </span>
                            </div>
                        )}

                        {/* Buttons */}
                        <div className="flex gap-2.5 pt-2">
                            {editingRecordId && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={handleDelete}
                                    disabled={isSubmitting}
                                    className="border-rose-200 text-rose-600 hover:bg-rose-50 rounded-xl h-11 px-3 cursor-pointer"
                                    title="Eliminar recolección de este día"
                                >
                                    <Trash2 className="w-4 h-4" />
                                </Button>
                            )}

                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setOpen(false)}
                                disabled={isSubmitting}
                                className="flex-1 border-slate-200 text-slate-600 hover:bg-slate-50 rounded-xl h-11 font-semibold cursor-pointer"
                            >
                                Cancelar
                            </Button>

                            <Button
                                type="submit"
                                disabled={isSubmitting}
                                className="flex-1 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl h-11 shadow-sm transition active:scale-95 cursor-pointer disabled:opacity-50"
                            >
                                {isSubmitting ? "Guardando..." : "Guardar Postura"}
                            </Button>
                        </div>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    );
}
