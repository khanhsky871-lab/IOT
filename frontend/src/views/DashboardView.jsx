import React, { useState, useEffect } from 'react';
import Topbar from '../components/Topbar';
import { Thermometer, Droplets, Sun, Wind, Lightbulb, Loader2, AlertCircle } from 'lucide-react';

const API_BASE = 'http://localhost:8080/api';

const DEFAULT_DEVICES = [
  { id: 1, deviceName: 'Đèn 1', pinRelay: 'D23', currentStatus: 'OFF' },
  { id: 2, deviceName: 'Đèn 2', pinRelay: 'D22', currentStatus: 'OFF' },
  { id: 3, deviceName: 'Đèn 3', pinRelay: 'GPIO19', currentStatus: 'OFF' },
  { id: 4, deviceName: 'Đèn 4', pinRelay: 'GPIO21', currentStatus: 'OFF' }
];

const SENSOR_CONFIGS = [
  {
    key: 'temp',
    title: 'Temperature',
    unit: '°C',
    maxVal: 50,
    color: '#22c55e',
    icon: Thermometer,
    textClass: 'text-emerald-400',
    iconBgClass: 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400',
    getBadge: (val) =>
      val > 35
        ? { label: 'High', cls: 'bg-rose-500/15 text-rose-400 border-rose-500/30' }
        : { label: 'Normal', cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' }
  },
  {
    key: 'humidity',
    title: 'Humidity',
    unit: '%',
    maxVal: 100,
    color: '#3b82f6',
    icon: Droplets,
    textClass: 'text-blue-400',
    iconBgClass: 'bg-blue-500/10 border-blue-500/20 text-blue-400',
    getBadge: () => ({
      label: 'Normal',
      cls: 'bg-blue-500/15 text-blue-400 border-blue-500/30'
    })
  },
  {
    key: 'light',
    title: 'Light Intensity',
    unit: 'lx',
    maxVal: 4095,
    color: '#ef4444',
    icon: Sun,
    textClass: 'text-rose-400',
    iconBgClass: 'bg-rose-500/10 border-rose-500/20 text-rose-400',
    getBadge: (val) =>
      val > 700
        ? { label: 'High', cls: 'bg-rose-500/15 text-rose-400 border-rose-500/30' }
        : { label: 'Normal', cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' }
  },
  {
    key: 'wind',
    title: 'Wind Speed',
    unit: 'm/s',
    maxVal: 30,
    color: '#a855f7',
    icon: Wind,
    textClass: 'text-purple-400',
    iconBgClass: 'bg-purple-500/10 border-purple-500/20 text-purple-400',
    getBadge: (val) =>
      val > 10
        ? { label: 'High', cls: 'bg-rose-500/15 text-rose-400 border-rose-500/30' }
        : { label: 'Normal', cls: 'bg-purple-500/15 text-purple-400 border-purple-500/30' }
  }
];

export default function DashboardView({ user, onLogout }) {
  const [currentMetrics, setCurrentMetrics] = useState({
    temp: 0,
    humidity: 0,
    light: 0,
    wind: 0
  });

  const [chartHistory, setChartHistory] = useState([
    { time: '08:00:00', temp: 24, humidity: 55, light: 600, wind: 2.5 },
    { time: '08:00:02', temp: 25, humidity: 58, light: 650, wind: 3.1 },
    { time: '08:00:04', temp: 24.8, humidity: 58.2, light: 720, wind: 3.5 }
  ]);

  const [devices, setDevices] = useState(DEFAULT_DEVICES);
  const [loadingLight, setLoadingLight] = useState({});
  const [controlError, setControlError] = useState('');

  // 1. Lấy trạng thái 4 Đèn từ Backend
  const fetchDeviceStatus = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/devices`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (res.status === 401 || res.status === 403) {
        onLogout?.();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          const sorted = [...data]
            .filter((d) => d.id >= 1 && d.id <= 4)
            .sort((a, b) => a.id - b.id);
          if (sorted.length > 0) {
            setDevices(sorted);
          }
        }
      }
    } catch (err) {
      console.error('Lỗi tải trạng thái thiết bị:', err);
    }
  };

  // 2. Lấy dữ liệu cảm biến mới nhất
  const fetchLatestSensors = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/sensors/data?limit=48`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (res.status === 401 || res.status === 403) {
        onLogout?.();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          const latestTemp = data.find((d) => d.unit === '°C' || d.id === 'SEN-01')?.value;
          const latestHumid = data.find((d) => d.unit === '%' || d.id === 'SEN-02')?.value;
          const latestLight = data.find((d) => d.unit === 'lx' || d.id === 'SEN-03')?.value;
          const latestWind = data.find((d) => d.unit === 'm/s' || d.id === 'SEN-04')?.value;

          setCurrentMetrics((prev) => ({
            temp: latestTemp ?? prev.temp,
            humidity: latestHumid ?? prev.humidity,
            light: latestLight ?? prev.light,
            wind: latestWind ?? prev.wind
          }));

          const grouped = new Map();
          data.forEach((item) => {
            const fullTime = item.time || '';
            const shortTime = fullTime.includes(' ') ? fullTime.split(' ')[1] : fullTime;
            if (!shortTime) return;

            if (!grouped.has(fullTime)) {
              grouped.set(fullTime, { time: shortTime });
            }
            const entry = grouped.get(fullTime);

            if (item.unit === '°C' || item.id === 'SEN-01') entry.temp = Number(item.value);
            else if (item.unit === '%' || item.id === 'SEN-02') entry.humidity = Number(item.value);
            else if (item.unit === 'lx' || item.id === 'SEN-03') entry.light = Number(item.value);
            else if (item.unit === 'm/s' || item.id === 'SEN-04') entry.wind = Number(item.value);
          });

          const chronological = Array.from(grouped.values()).slice(0, 12).reverse();
          if (chronological.length > 0) {
            let lastT = 0;
            let lastH = 0;
            let lastL = 0;
            let lastW = 0;
            const normalized = chronological.map((pt) => {
              if (pt.temp !== undefined) lastT = pt.temp;
              if (pt.humidity !== undefined) lastH = pt.humidity;
              if (pt.light !== undefined) lastL = pt.light;
              if (pt.wind !== undefined) lastW = pt.wind;
              return {
                time: pt.time,
                temp: pt.temp ?? lastT,
                humidity: pt.humidity ?? lastH,
                light: pt.light ?? lastL,
                wind: pt.wind ?? lastW
              };
            });
            setChartHistory(normalized);
          }
        }
      }
    } catch (err) {
      console.error('Lỗi tải dữ liệu cảm biến:', err);
    }
  };

  useEffect(() => {
    fetchDeviceStatus();
    fetchLatestSensors();

    const interval = setInterval(() => {
      fetchLatestSensors();
      fetchDeviceStatus();
    }, 2000);

    return () => clearInterval(interval);
  }, []);

  // 3. Gửi lệnh Bật/Tắt từng Đèn (1, 2, 3, 4)
  const handleToggleLight = async (device) => {
    const deviceId = device.id;
    if (loadingLight[deviceId]) return;

    const isCurrentlyOn = device.currentStatus === 'ON';
    const nextStatus = isCurrentlyOn ? 'OFF' : 'ON';
    const actionText = isCurrentlyOn ? 'Turn off' : 'Turn on';

    setControlError('');
    setLoadingLight((prev) => ({ ...prev, [deviceId]: true }));

    const token = localStorage.getItem('token');

    try {
      const res = await fetch(`${API_BASE}/devices/control`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          deviceId: deviceId,
          userId: user?.id || 1,
          action: actionText,
          triggerBy: 'Web Dashboard'
        })
      });

      if (res.status === 401 || res.status === 403) {
        onLogout?.();
        return;
      }

      if (res.ok) {
        setDevices((prev) =>
          prev.map((d) => (d.id === deviceId ? { ...d, currentStatus: nextStatus } : d))
        );
      } else {
        const errData = await res.json().catch(() => ({}));
        setControlError(errData.message || 'ESP32 không phản hồi!');
      }
    } catch (err) {
      console.error('Lỗi điều khiển đèn:', err);
      setControlError('Không thể kết nối tới Backend!');
    } finally {
      setLoadingLight((prev) => ({ ...prev, [deviceId]: false }));
    }
  };

  // Tính tọa độ vẽ biểu đồ SVG (viewBox 0 0 500 135)
  const getChartPoints = (key, maxVal) => {
    if (chartHistory.length === 0) return [];
    return chartHistory.map((pt, idx) => {
      const x =
        chartHistory.length === 1
          ? 490
          : (idx / (chartHistory.length - 1)) * 456 + 34;
      const val = Math.min(Math.max(Number(pt[key]) || 0, 0), maxVal);
      const y = 126 - (val / maxVal) * 116;
      return { x, y };
    });
  };

  return (
    <div className="h-full flex flex-col justify-between gap-2.5 lg:overflow-hidden overflow-y-auto">
      <div className="shrink-0 -mb-4">
        <Topbar title="Dashboard" user={user} />
      </div>

      {/* 1. BÊN TRÊN: 4 BIỂU ĐỒ REALTIME DẠNG 2x2 TỰ ĐỘNG CO GIÃN VỪA 1 TRANG */}
      <div className="grid grid-cols-1 md:grid-cols-2 md:grid-rows-2 gap-2.5 flex-1 min-h-0">
        {SENSOR_CONFIGS.map((sensor) => {
          const points = getChartPoints(sensor.key, sensor.maxVal);
          const polylineStr = points.map((p) => `${p.x},${p.y}`).join(' ');
          const areaStr =
            points.length >= 2
              ? `${points[0].x},126 ${polylineStr} ${points[points.length - 1].x},126`
              : '';
          const lastPoint = points[points.length - 1];
          const midTime = chartHistory[Math.floor(chartHistory.length / 2)]?.time || '--:--:--';
          const firstTime = chartHistory[0]?.time || '--:--:--';
          const lastTime = chartHistory[chartHistory.length - 1]?.time || '--:--:--';

          return (
            <div
              key={sensor.key}
              className="bg-[#0f172a] border border-[#1e293b] rounded-xl px-3.5 py-2.5 flex flex-col justify-between min-h-0"
            >
              <div className="flex items-center justify-between mb-1 shrink-0">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: sensor.color }}
                  ></span>
                  <h3 className="text-xs font-bold text-white">{sensor.title}</h3>
                  <span className="text-[10px] text-gray-400">({sensor.unit})</span>
                </div>
                <span className={`text-xs font-bold font-mono ${sensor.textClass}`}>
                  {currentMetrics[sensor.key]} {sensor.unit}
                </span>
              </div>

              <div className="flex-1 min-h-0 flex items-center justify-center py-0.5">
                <svg viewBox="0 0 500 135" className="w-full h-full overflow-visible">
                  <defs>
                    <linearGradient id={`grad-${sensor.key}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={sensor.color} stopOpacity="0.3" />
                      <stop offset="100%" stopColor={sensor.color} stopOpacity="0.0" />
                    </linearGradient>
                  </defs>

                  <text x="28" y="14" textAnchor="end" fill="#64748b" fontSize="9" fontFamily="monospace">
                    {sensor.maxVal}
                  </text>
                  <text x="28" y="71" textAnchor="end" fill="#64748b" fontSize="9" fontFamily="monospace">
                    {Math.round(sensor.maxVal / 2)}
                  </text>
                  <text x="28" y="129" textAnchor="end" fill="#64748b" fontSize="9" fontFamily="monospace">
                    0
                  </text>

                  {[10, 39, 68, 97, 126].map((y) => (
                    <line
                      key={y}
                      x1="34"
                      y1={y}
                      x2="490"
                      y2={y}
                      stroke="#1e293b"
                      strokeDasharray="4 4"
                    />
                  ))}

                  {areaStr && (
                    <polygon points={areaStr} fill={`url(#grad-${sensor.key})`} />
                  )}

                  {points.length >= 2 && (
                    <polyline
                      fill="none"
                      stroke={sensor.color}
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={polylineStr}
                    />
                  )}

                  {lastPoint && (
                    <circle
                      cx={lastPoint.x}
                      cy={lastPoint.y}
                      r="3.5"
                      fill={sensor.color}
                      stroke="#0f172a"
                      strokeWidth="1.5"
                    />
                  )}
                </svg>
              </div>

              <div className="flex justify-between text-[9px] text-gray-500 font-mono pt-1 border-t border-[#1e293b]/80 shrink-0">
                <span>{firstTime}</span>
                <span>{midTime}</span>
                <span>{lastTime}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* 2. BÊN DƯỚI: 4 KHUNG GIÁ TRỊ THU NHỎ (TRÁI) + 4 ĐÈN (PHẢI) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-stretch shrink-0">
        {/* Bên trái: 4 Khung giá trị cảm biến thu nhỏ (2x2) */}
        <div className="lg:col-span-7 grid grid-cols-2 gap-2">
          {SENSOR_CONFIGS.map((sensor) => {
            const Icon = sensor.icon;
            const value = currentMetrics[sensor.key];
            const badge = sensor.getBadge(value);

            return (
              <div
                key={sensor.key}
                className="bg-[#0f172a] border border-[#1e293b] rounded-xl px-3 py-2 flex items-center justify-between"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider truncate">
                      {sensor.title}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border leading-none ${badge.cls}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                  <div className="text-lg font-bold text-white leading-tight mt-0.5">
                    {value}{' '}
                    <span className="text-[11px] font-normal text-gray-400">{sensor.unit}</span>
                  </div>
                </div>
                <div
                  className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${sensor.iconBgClass}`}
                >
                  <Icon size={16} />
                </div>
              </div>
            );
          })}
        </div>

        {/* Bên phải: Khung điều khiển 4 Đèn */}
        <div className="lg:col-span-5 bg-[#0f172a] border border-[#1e293b] rounded-xl px-3 py-2 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <h3 className="text-[11px] font-bold text-white truncate">
              Actuator Controls <span className="text-gray-400 font-normal">• 4 Relays</span>
            </h3>
            {controlError ? (
              <span className="flex items-center gap-1 text-[10px] text-rose-400 truncate">
                <AlertCircle size={11} className="shrink-0" />
                {controlError}
              </span>
            ) : (
              <span className="text-[9px] text-gray-400 font-mono bg-[#0a0f1d] px-1.5 py-0.5 rounded border border-[#1e293b] shrink-0">
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            {devices.map((device) => {
              const isOn = device.currentStatus === 'ON';
              const isLoading = Boolean(loadingLight[device.id]);

              return (
                <div
                  key={device.id}
                  className="px-2.5 py-1.5 bg-[#0a0f1d] border border-[#1e293b] rounded-lg flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className={`p-1 rounded-md transition shrink-0 ${
                        isOn
                          ? 'bg-amber-400/20 text-amber-300 shadow-sm shadow-amber-500/20'
                          : 'bg-[#1e293b] text-gray-500'
                      }`}
                    >
                      <Lightbulb size={14} />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-[11px] font-bold text-white leading-tight truncate">
                        {device.deviceName || `Đèn ${device.id}`}
                      </h4>
                      <p className="text-[9px] text-gray-400 font-mono leading-tight truncate">
                        {device.pinRelay || `GPIO${device.id}`} • {isOn ? 'ON' : 'OFF'}
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={() => handleToggleLight(device)}
                    disabled={isLoading}
                    className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                      isOn ? 'bg-blue-600' : 'bg-gray-700'
                    } ${isLoading ? 'opacity-60 cursor-wait' : 'cursor-pointer'}`}
                  >
                    {isLoading ? (
                      <Loader2 size={11} className="text-white animate-spin mx-auto" />
                    ) : (
                      <div
                        className={`w-4 h-4 rounded-full bg-white transition-transform ${
                          isOn ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}