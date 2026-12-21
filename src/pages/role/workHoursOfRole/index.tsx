import { ErrorState } from "@/components/ErrorState";
import { LoadingState } from "@/components/LoadingState";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRole, useRoleWorkHours, useUpdateRoleWorkHours } from "@/hooks/role";
import { cn } from "@/lib/utils";
import { RoleWorkHourWindow } from "@/types/role";
import { getRoleId } from "@/utils/storage";
import {
  isConfirmed,
  showConfirmationAlert,
  showSuccessAlert,
} from "@/utils/sweetAlert";
import {
  FULL_DAY,
  WORK_DAYS,
  findWorkHoursProblem,
  getDayName,
  getJakartaNow,
  isFullDay,
  isOvernight,
  isWithinWorkHours,
  sortWindows,
  timeToMinutes,
} from "@/utils/workHours";
import {
  ArrowLeft,
  Clock,
  Copy,
  Loader2,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";

type EditableWindow = RoleWorkHourWindow & { key: number };
type DayMode = "off" | "full" | "custom";

const DEFAULT_WINDOW = { startTime: "08:00", endTime: "17:00" };

let nextKey = 1;
const withKey = (window: RoleWorkHourWindow): EditableWindow => ({
  ...window,
  key: nextKey++,
});

const minutesToTime = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
};

const getDayMode = (dayWindows: RoleWorkHourWindow[]): DayMode => {
  if (dayWindows.length === 0) return "off";
  if (dayWindows.length === 1 && isFullDay(dayWindows[0])) return "full";
  return "custom";
};

const DAY_MODE_OPTIONS: { value: DayMode; label: string }[] = [
  { value: "custom", label: "Jam tertentu" },
  { value: "full", label: "24 jam" },
  { value: "off", label: "Libur" },
];

export default function JamKerjaPeran() {
  const { id = "" } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [enabled, setEnabled] = useState(false);
  const [windows, setWindows] = useState<EditableWindow[]>([]);
  const [error, setError] = useState<string | null>(null);

  const { data: role } = useRole({ id }, { staleTime: 5000 });

  const {
    data: workHours,
    isLoading,
    isError,
    refetch,
  } = useRoleWorkHours({ id }, { refetchOnMount: "always" });

  useEffect(() => {
    if (workHours) {
      setEnabled(workHours.enabled);
      setWindows(workHours.windows.map(withKey));
    }
  }, [workHours]);

  const updateWorkHours = useUpdateRoleWorkHours({
    onSuccess: () => {
      showSuccessAlert("Berhasil!", "Jam kerja peran berhasil disimpan").then(
        () => navigate(`/peran/${id}`)
      );
    },
    onError: (err: Error) => {
      try {
        const errorObj = JSON.parse(err.message);
        setError(errorObj.details?.[0]?.message || errorObj.message);
      } catch {
        setError("Terjadi kesalahan saat menyimpan jam kerja peran");
      }
    },
  });

  // Insertion order, so rows don't jump around while a time is being typed
  const windowsOfDay = (dayOfWeek: number) =>
    windows.filter((w) => w.dayOfWeek === dayOfWeek);

  const replaceDay = (dayOfWeek: number, dayWindows: RoleWorkHourWindow[]) => {
    setError(null);
    setWindows((prev) => [
      ...prev.filter((w) => w.dayOfWeek !== dayOfWeek),
      ...dayWindows.map((w) => withKey({ ...w, dayOfWeek })),
    ]);
  };

  const handleDayModeChange = (dayOfWeek: number, mode: DayMode) => {
    if (mode === "off") replaceDay(dayOfWeek, []);
    if (mode === "full") replaceDay(dayOfWeek, [{ dayOfWeek, ...FULL_DAY }]);
    if (mode === "custom") {
      replaceDay(dayOfWeek, [{ dayOfWeek, ...DEFAULT_WINDOW }]);
    }
  };

  const handleAddWindow = (dayOfWeek: number) => {
    const dayWindows = sortWindows(
      windowsOfDay(dayOfWeek).filter((w) => w.startTime && w.endTime)
    );
    const last = dayWindows[dayWindows.length - 1];

    // Start where the last window ends, for one hour, when that fits in the day
    let newWindow = { startTime: "", endTime: "" };
    if (last && !isOvernight(last)) {
      const start = timeToMinutes(last.endTime);
      if (start + 60 <= 24 * 60) {
        newWindow = {
          startTime: minutesToTime(start),
          endTime: start + 60 === 24 * 60 ? "24:00" : minutesToTime(start + 60),
        };
      }
    }

    setError(null);
    setWindows((prev) => [...prev, withKey({ dayOfWeek, ...newWindow })]);
  };

  const handleWindowChange = (
    key: number,
    field: "startTime" | "endTime",
    value: string
  ) => {
    setError(null);
    setWindows((prev) =>
      prev.map((w) => (w.key === key ? { ...w, [field]: value } : w))
    );
  };

  const handleRemoveWindow = (key: number) => {
    setError(null);
    setWindows((prev) => prev.filter((w) => w.key !== key));
  };

  const handleCopyToAllDays = (dayOfWeek: number) => {
    const source = windowsOfDay(dayOfWeek);
    const dayName = getDayName(dayOfWeek);

    showConfirmationAlert(
      "Terapkan ke Semua Hari",
      `Jam kerja hari ${dayName} akan menggantikan jam kerja di semua hari lain. Lanjutkan?`,
      "Ya, Terapkan",
      "Batal"
    ).then((result) => {
      if (!isConfirmed(result)) return;
      setError(null);
      setWindows(
        WORK_DAYS.flatMap((day) =>
          source.map((w) =>
            withKey({
              dayOfWeek: day.dayOfWeek,
              startTime: w.startTime,
              endTime: w.endTime,
            })
          )
        )
      );
    });
  };

  const handleSave = () => {
    setError(null);

    if (enabled && windows.length === 0) {
      setError(
        "Tambahkan minimal satu jam kerja, atau nonaktifkan pembatasan jam kerja agar peran bisa akses kapan saja"
      );
      return;
    }

    const problem = findWorkHoursProblem(windows);
    if (problem) {
      setError(problem);
      return;
    }

    const isOwnRole = getRoleId() === id;
    const locksOutSelf = isOwnRole && enabled && !isWithinWorkHours(windows);

    const message = locksOutSelf
      ? "Peran ini adalah peran Anda sendiri, dan saat ini berada di luar jam kerja yang baru. Setelah disimpan, Anda akan otomatis keluar dalam beberapa saat dan tidak bisa login sampai jam kerja berikutnya. Lanjutkan?"
      : enabled
      ? "Pengguna dengan peran ini hanya bisa login pada jam kerja yang ditentukan. Pengguna yang sedang login di luar jam kerja akan otomatis keluar. Lanjutkan?"
      : "Pembatasan jam kerja dinonaktifkan. Pengguna dengan peran ini bisa akses kapan saja. Lanjutkan?";

    showConfirmationAlert(
      "Simpan Jam Kerja",
      message,
      "Ya, Simpan",
      "Batal"
    ).then((result) => {
      if (isConfirmed(result)) {
        updateWorkHours.mutate({ id, enabled, windows });
      }
    });
  };

  const isSubmitting = updateWorkHours.isPending;
  const now = getJakartaNow();

  return (
    <div className="px-4 space-y-6 sm:px-0">
      <div className="flex items-center">
        <Link to={`/peran/${id}`}>
          <Button variant="ghost" size="sm" className="mr-2">
            <ArrowLeft className="w-4 h-4 mr-1" />
            Kembali
          </Button>
        </Link>
        <h1 className="text-2xl font-bold text-gray-900">Jam Kerja Peran</h1>
      </div>

      <Card className="border border-gray-200 rounded-lg shadow-sm">
        <CardHeader>
          <CardTitle>
            Jam Kerja {role?.name ? `- ${role.name}` : ""}
          </CardTitle>
          <CardDescription>
            Atur kapan pengguna dengan peran ini bisa login dan menggunakan
            sistem. Semua jam dalam WIB (Asia/Jakarta). Waktu sekarang:{" "}
            {getDayName(now.dayOfWeek)}{" "}
            {String(Math.floor(now.minuteOfDay / 60)).padStart(2, "0")}:
            {String(now.minuteOfDay % 60).padStart(2, "0")} WIB.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <LoadingState text="Memuat jam kerja..." />
          ) : isError ? (
            <ErrorState
              title="Gagal memuat jam kerja"
              message="Terjadi kesalahan pada server"
              onRetry={refetch}
              retryButtonText="Coba lagi"
            />
          ) : (
            <div className="space-y-6">
              {error && (
                <div className="p-3 text-sm text-red-600 border border-red-200 rounded-md bg-red-50">
                  {error}
                </div>
              )}

              <div className="flex items-start gap-3 p-4 border border-gray-200 rounded-lg bg-gray-50">
                <Checkbox
                  id="workHoursEnabled"
                  checked={enabled}
                  onCheckedChange={(checked) => {
                    setError(null);
                    setEnabled(checked === true);
                  }}
                  className="mt-0.5"
                />
                <div>
                  <Label
                    htmlFor="workHoursEnabled"
                    className="font-medium text-gray-900 cursor-pointer"
                  >
                    Batasi akses berdasarkan jam kerja
                  </Label>
                  <p className="mt-1 text-sm text-gray-500">
                    {enabled
                      ? "Pengguna hanya bisa login dan menggunakan sistem pada jam di bawah. Di luar jam tersebut, pengguna tidak bisa login dan yang sedang login akan otomatis keluar."
                      : "Tidak aktif: pengguna dengan peran ini bisa akses kapan saja. Jadwal di bawah tetap tersimpan tetapi tidak diterapkan."}
                  </p>
                </div>
              </div>

              <div
                className={cn(
                  "border border-gray-200 rounded-lg divide-y divide-gray-200",
                  !enabled && "opacity-60"
                )}
              >
                {WORK_DAYS.map((day) => {
                  const dayWindows = windowsOfDay(day.dayOfWeek);
                  const mode = getDayMode(dayWindows);

                  return (
                    <div
                      key={day.dayOfWeek}
                      className="flex flex-col gap-3 p-4 md:flex-row md:items-start"
                    >
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 md:w-80 md:flex-shrink-0 md:flex-nowrap">
                        <span className="w-16 font-medium text-gray-900">
                          {day.name}
                        </span>
                        <div className="inline-flex overflow-hidden border border-gray-200 rounded-md">
                          {DAY_MODE_OPTIONS.map((option) => (
                            <button
                              key={option.value}
                              type="button"
                              onClick={() =>
                                handleDayModeChange(day.dayOfWeek, option.value)
                              }
                              className={cn(
                                "px-2.5 py-1.5 text-xs font-medium whitespace-nowrap border-l border-gray-200 first:border-l-0",
                                mode === option.value
                                  ? "bg-blue-600 text-white"
                                  : "bg-white text-gray-600 hover:bg-gray-50"
                              )}
                            >
                              {option.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex-1 space-y-2">
                        {mode === "off" && (
                          <p className="py-1 text-sm text-gray-500">
                            Tidak bisa akses sepanjang hari
                          </p>
                        )}

                        {mode === "full" && (
                          <p className="py-1 text-sm text-gray-600">
                            Bisa akses sepanjang hari (00:00 - 24:00)
                          </p>
                        )}

                        {mode === "custom" &&
                          dayWindows.map((window) => (
                            <div
                              key={window.key}
                              className="flex flex-wrap items-center gap-2"
                            >
                              <Clock className="hidden w-4 h-4 text-gray-400 sm:block" />
                              <Input
                                type="time"
                                aria-label={`Jam mulai ${day.name}`}
                                value={window.startTime}
                                onChange={(e) =>
                                  handleWindowChange(
                                    window.key,
                                    "startTime",
                                    e.target.value
                                  )
                                }
                                className="flex-1 min-w-0 sm:flex-none sm:w-32"
                              />
                              <span className="text-gray-500">s/d</span>
                              <Input
                                type="time"
                                aria-label={`Jam selesai ${day.name}`}
                                // "24:00" cannot be typed in a time input; 00:00 means the same here
                                value={
                                  window.endTime === "24:00"
                                    ? "00:00"
                                    : window.endTime
                                }
                                onChange={(e) =>
                                  handleWindowChange(
                                    window.key,
                                    "endTime",
                                    e.target.value
                                  )
                                }
                                className="flex-1 min-w-0 sm:flex-none sm:w-32"
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="w-8 h-8 p-0 text-red-600 hover:text-red-700 hover:bg-red-50"
                                onClick={() => handleRemoveWindow(window.key)}
                                title="Hapus jam"
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                              {window.startTime &&
                                window.endTime &&
                                window.startTime !== window.endTime &&
                                isOvernight(window) && (
                                  <span className="w-full text-xs text-amber-600 sm:w-auto">
                                    {timeToMinutes(window.endTime) === 0
                                      ? "sampai tengah malam"
                                      : `sampai ${window.endTime} hari berikutnya`}
                                  </span>
                                )}
                            </div>
                          ))}

                        <div className="flex flex-wrap gap-2">
                          {mode === "custom" && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="text-blue-600 border-blue-200 hover:bg-blue-50"
                              onClick={() => handleAddWindow(day.dayOfWeek)}
                            >
                              <Plus className="w-4 h-4 mr-1" />
                              Tambah jam
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-gray-500 hover:text-gray-700"
                            onClick={() => handleCopyToAllDays(day.dayOfWeek)}
                          >
                            <Copy className="w-4 h-4 mr-1" />
                            Terapkan ke semua hari
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <p className="text-sm text-gray-500">
                Jam yang melewati tengah malam (misal 22:00 s/d 06:00) dihitung
                sampai hari berikutnya. Untuk sampai tengah malam, isi jam
                selesai 00:00.
              </p>

              <div className="flex justify-end gap-3">
                <Button
                  variant="outline"
                  onClick={() => navigate(`/peran/${id}`)}
                  disabled={isSubmitting}
                  type="button"
                >
                  Batal
                </Button>
                <Button
                  type="button"
                  onClick={handleSave}
                  disabled={isSubmitting}
                  className="text-white bg-blue-600 hover:bg-blue-700"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Menyimpan...
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4 mr-2" />
                      Simpan
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
