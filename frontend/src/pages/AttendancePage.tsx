import { useState, useEffect, useCallback } from 'react';
import {
    Form, Input, Select, Table, Button, Space, Tag, Modal,
    Popconfirm, Upload, message, DatePicker, Tooltip, Popover, Badge,
} from 'antd';
import {
    EditOutlined, DeleteOutlined, ReloadOutlined, UploadOutlined,
    DownloadOutlined, SearchOutlined, ClearOutlined, CheckCircleOutlined, CloseCircleOutlined,
} from '@ant-design/icons';
import { useAuth } from '../contexts/AuthContext';
import { downloadCsvTemplate, normalizeDate } from '../utils/csvTemplate';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import { attendancesApi, employeesApi } from '../api/client';
import DeleteFilteredButton from '../components/DeleteFilteredButton';
import useFilteredTableData from '../hooks/useFilteredTableData';
import { bulkDeleteIds } from '../utils/bulkDeleteIds';

const jobdescOptions = [
    'Troubleshoot', 'Project Inventory', 'Admin', 'VAS', 'Return',
    'Putaway', 'Inspect', 'Bongkaran', 'Damage Project', 'Cycle Count', 'Investigation VAR',
    'Receive', 'STO',
].map(v => ({ label: v, value: v }));

// Company options — filled in manually by Leader/Supervisor (not at clock in/out)
const companyOptions = ['GTI', 'JC', 'ACI'];
const companySelectOptions = companyOptions.map(v => ({ label: v, value: v }));
const brandOptions = [
    'MARS',
    'MAKUKU GROUP',
    'COLGATE',
    'ACEKID',
    'COMFEE',
    'MATTEL',
    'FTI (SENKA, TSUBAKI, FINO & SUPERMILD)',
    'GAABOR',
    'OPPO',
    'MMC',
    'DOJAKO',
    'ATK (Carton Box, Bubble Wrap, Lakban dll)',
    'BIOLAGE',
    'LOREAL',
    'FIRDA',
    'Multi-Brand',
    'CLEARANCE',
].map(brand => ({ label: brand, value: brand }));

// Jobdesc → Divisi mapping
const divisiMap: Record<string, string> = {
    'Troubleshoot': 'Inventory', 'Project Inventory': 'Inventory',
    'Admin': 'Inbound', 'VAS': 'Inbound', 'Return': 'Return',
    'Putaway': 'Inbound', 'Inspect': 'Inbound', 'Bongkaran': 'Inbound',
    'Damage Project': 'Inventory', 'Cycle Count': 'Inventory', 'Investigation VAR': 'Inventory',
    'Receive': 'Inbound', 'STO': 'Inventory',
};

const calcWorkhourMin = (clockIn: string, clockOut: string): number => {
    if (!clockIn || !clockOut) return 0;
    const inParts = clockIn.split(':').map(Number);
    const outParts = clockOut.split(':').map(Number);
    const inSec = (inParts[0] || 0) * 3600 + (inParts[1] || 0) * 60 + (inParts[2] || 0);
    const outSec = (outParts[0] || 0) * 3600 + (outParts[1] || 0) * 60 + (outParts[2] || 0);
    let diff = outSec - inSec;
    if (diff < 0) diff += 86400; // cross-midnight: add 24 hours
    return Math.floor(diff / 60);
};

const formatMinutes = (totalMin: number): string => {
    if (totalMin <= 0) return '0:00';
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return `${h}:${m.toString().padStart(2, '0')}`;
};

const calcOvertime = (totalMin: number): string => {
    if (totalMin < 570) return '0:00'; // < 9:30
    return formatMinutes(totalMin - 540); // workhour - 9:00
};

const calcRemarks = (clockIn: string, clockOut: string): string => {
    if (!clockOut) return '-'; // still active
    const totalMin = calcWorkhourMin(clockIn, clockOut);
    if (totalMin <= 0) return 'Anomaly';
    if (totalMin < 521) return 'Anomaly';     // below 8:41
    if (totalMin <= 570) return 'Normal';      // 8:41 – 9:30
    if (totalMin <= 720) return 'Overtime';    // 9:31 – 12:00
    return 'Anomaly';                          // above 12:00
};

interface AttRecord { id: number; date: string; nik: string; name: string; jobdesc: string; company: string; brand: string; note: string; status_employee: string; clock_in: string; clock_out: string; status: string; approval_status: string; approval_note: string; }
interface EmpRecord { nik: string; name: string; status: string; }

export default function AttendancePage() {
    const { user } = useAuth();
    const [data, setData] = useState<AttRecord[]>([]);
    const [employees, setEmployees] = useState<EmpRecord[]>([]);
    const [loading, setLoading] = useState(false);
    const [search, setSearch] = useState('');
    const [selectedKeys, setSelectedKeys] = useState<number[]>([]);
    const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>({});
    const [dateRange, setDateRange] = useState<[Dayjs, Dayjs] | null>(null);
    const [editRecord, setEditRecord] = useState<AttRecord | null>(null);
    const [editModalOpen, setEditModalOpen] = useState(false);
    const [approvalModalOpen, setApprovalModalOpen] = useState(false);
    const [approvalRecord, setApprovalRecord] = useState<AttRecord | null>(null);
    const [approvalNote, setApprovalNote] = useState('');
    const [editForm] = Form.useForm();

    const canDelete = user?.role === 'admin' || user?.role === 'supervisor';
    const isSupervisor = user?.role === 'supervisor';
    // Company is filled in manually by Leader (Supervisor as superuser)
    const canEditCompany = user?.role === 'leader' || user?.role === 'supervisor';

    const empMap: Record<string, EmpRecord> = {};
    employees.forEach(e => { if (e.nik) empMap[e.nik.toLowerCase()] = e; });

    const fetchData = useCallback(async () => {
        setLoading(true);
        try {
            const [attRes, empRes] = await Promise.all([attendancesApi.list(), employeesApi.list()]);
            const attData = (attRes.data || []) as AttRecord[];
            setData(attData);
            setEmployees((empRes.data || []) as EmpRecord[]);
        } catch { message.error('Gagal memuat data'); }
        setLoading(false);
    }, []);

    useEffect(() => { fetchData(); }, [fetchData]);

    // Edit / Delete
    const getEmployeeStatus = (r: AttRecord) =>
        r.status_employee || empMap[r.nik?.toLowerCase()]?.status || '';

    const handleEdit = (r: AttRecord) => {
        setEditRecord(r);
        editForm.setFieldsValue({ ...r, status_employee: getEmployeeStatus(r) });
        setEditModalOpen(true);
    };
    const handleSave = async () => {
        const vals = await editForm.validateFields();
        try { if (editRecord) { await attendancesApi.update(editRecord.id, vals); message.success('Data diupdate'); } setEditModalOpen(false); fetchData(); }
        catch { message.error('Gagal menyimpan'); }
    };

    // Inline company edit (Leader/Supervisor only) — applied from the table dropdown
    const handleCompanyChange = async (r: AttRecord, company: string) => {
        setData(prev => prev.map(x => (x.id === r.id ? { ...x, company } : x)));
        try {
            await attendancesApi.update(r.id, { ...r, company, updated_by: user?.username || '' });
            message.success(`Company ${r.name}: ${company || '-'}`);
        } catch {
            message.error('Gagal menyimpan company');
            fetchData();
        }
    };
    const handleBrandChange = async (r: AttRecord, brand: string) => {
        setData(prev => prev.map(x => (x.id === r.id ? { ...x, brand } : x)));
        try {
            await attendancesApi.update(r.id, { ...r, brand, updated_by: user?.username || '' });
            message.success(`Brand ${r.name}: ${brand || '-'}`);
        } catch {
            message.error('Gagal menyimpan brand');
            fetchData();
        }
    };
    const handleNoteSave = async (r: AttRecord, note: string) => {
        setData(prev => prev.map(x => (x.id === r.id ? { ...x, note } : x)));
        setNoteDrafts(prev => {
            const next = { ...prev };
            delete next[r.id];
            return next;
        });
        try {
            await attendancesApi.update(r.id, { ...r, note, updated_by: user?.username || '' });
            message.success(`Note ${r.name} berhasil disimpan`);
        } catch {
            message.error('Gagal menyimpan note');
            fetchData();
        }
    };
    const handleEmployeeStatusChange = async (r: AttRecord, status_employee: string) => {
        setData(prev => prev.map(x => (x.id === r.id ? { ...x, status_employee } : x)));
        try {
            await attendancesApi.update(r.id, { ...r, status_employee, updated_by: user?.username || '' });
            message.success(`Status ${r.name}: ${status_employee || '-'}`);
        } catch {
            message.error('Gagal menyimpan status');
            fetchData();
        }
    };
    const handleDelete = async (id: number) => {
        try { await attendancesApi.remove(id); message.success('Dihapus'); fetchData(); } catch { message.error('Gagal menghapus'); }
    };
    const handleBulkDelete = async () => {
        try { await attendancesApi.bulkDelete(selectedKeys); message.success(`${selectedKeys.length} data dihapus`); setSelectedKeys([]); fetchData(); } catch { message.error('Gagal menghapus'); }
    };

    // Approval
    const handleApproveClick = (r: AttRecord) => {
        setApprovalRecord(r);
        setApprovalNote(r.approval_note || '');
        setApprovalModalOpen(true);
    };
    const handleApprove = async () => {
        if (!approvalRecord) return;
        try {
            await attendancesApi.update(approvalRecord.id, {
                ...approvalRecord,
                approval_status: 'Approved',
                approval_note: approvalNote.trim(),
                updated_by: user?.username || '',
            });
            message.success('Anomaly di-approve');
            setApprovalModalOpen(false);
            fetchData();
        } catch { message.error('Gagal approve'); }
    };
    const handleUnapprove = async (r: AttRecord) => {
        try {
            await attendancesApi.update(r.id, {
                ...r,
                approval_status: '',
                approval_note: '',
                updated_by: user?.username || '',
            });
            message.success('Approval dicabut');
            fetchData();
        } catch { message.error('Gagal mencabut approval'); }
    };
    const handleReject = async (r: AttRecord) => {
        Modal.confirm({
            title: 'Reject Anomaly',
            content: `Reject anomaly untuk ${r.name} (${r.date})?`,
            okText: 'Reject',
            okType: 'danger',
            cancelText: 'Batal',
            onOk: async () => {
                try {
                    await attendancesApi.update(r.id, {
                        ...r,
                        approval_status: 'Rejected',
                        approval_note: '',
                        updated_by: user?.username || '',
                    });
                    message.success('Anomaly di-reject');
                    fetchData();
                } catch { message.error('Gagal reject'); }
            },
        });
    };

    // Bulk Approve / Reject selected rows
    const handleBulkApprove = async () => {
        const targets = filteredData.filter(r => selectedKeys.includes(r.id));
        // Skip auto-approved (Normal) and already approved
        const toApprove = targets.filter(r => {
            const remark = calcRemarks(r.clock_in, r.clock_out);
            if (remark === 'Normal') return false; // auto-approved
            if (r.approval_status === 'Approved') return false;
            return true;
        });
        if (toApprove.length === 0) { message.info('Tidak ada data yang perlu di-approve'); return; }
        Modal.confirm({
            title: `Approve ${toApprove.length} data?`,
            content: `${toApprove.length} record yang di-checklist akan di-approve.`,
            okText: 'Approve All',
            cancelText: 'Batal',
            onOk: async () => {
                const hide = message.loading(`Approving... 0/${toApprove.length}`, 0);
                let done = 0;
                try {
                    for (const r of toApprove) {
                        await attendancesApi.update(r.id, { ...r, approval_status: 'Approved', approval_note: '', updated_by: user?.username || '' });
                        done++;
                    }
                    hide();
                    message.success(`✅ ${done} data berhasil di-approve`);
                    setSelectedKeys([]); fetchData();
                } catch { hide(); message.error(`Gagal approve (${done}/${toApprove.length} berhasil)`); fetchData(); }
            },
        });
    };
    const handleBulkReject = async () => {
        const targets = filteredData.filter(r => selectedKeys.includes(r.id));
        const toReject = targets.filter(r => {
            const remark = calcRemarks(r.clock_in, r.clock_out);
            if (remark === 'Normal') return false;
            if (r.approval_status === 'Rejected') return false;
            return true;
        });
        if (toReject.length === 0) { message.info('Tidak ada data yang perlu di-reject'); return; }
        Modal.confirm({
            title: `Reject ${toReject.length} data?`,
            content: `${toReject.length} record yang di-checklist akan di-reject.`,
            okText: 'Reject All',
            okType: 'danger',
            cancelText: 'Batal',
            onOk: async () => {
                const hide = message.loading(`Rejecting... 0/${toReject.length}`, 0);
                let done = 0;
                try {
                    for (const r of toReject) {
                        await attendancesApi.update(r.id, { ...r, approval_status: 'Rejected', approval_note: '', updated_by: user?.username || '' });
                        done++;
                    }
                    hide();
                    message.success(`✅ ${done} data berhasil di-reject`);
                    setSelectedKeys([]); fetchData();
                } catch { hide(); message.error(`Gagal reject (${done}/${toReject.length} berhasil)`); fetchData(); }
            },
        });
    };

    const handleClearAll = () => {
        Modal.confirm({
            title: '⚠️ Clear All Data',
            content: `Apakah Anda yakin ingin menghapus SEMUA ${data.length} data Attendance? Tindakan ini tidak bisa dibatalkan!`,
            okText: 'Ya, Hapus Semua',
            okType: 'danger',
            cancelText: 'Batal',
            onOk: async () => {
                try {
                    await attendancesApi.sync([]);
                    message.success('Semua data Attendance berhasil dihapus');
                    setSelectedKeys([]);
                    fetchData();
                } catch { message.error('Gagal menghapus semua data'); }
            },
        });
    };

    // Export
    const handleExport = () => {
        const hdr = ['date', 'nik', 'name', 'company', 'brand', 'note', 'status_employee', 'jobdesc', 'divisi', 'clock_in', 'clock_out', 'shift', 'workhour', 'overtime', 'remarks'];
        const rows = filteredData.map(r => {
            const totalMin = calcWorkhourMin(r.clock_in, r.clock_out);
            return [r.date, r.nik, r.name, r.company, r.brand, r.note, getEmployeeStatus(r), r.jobdesc, divisiMap[r.jobdesc] || '', r.clock_in, r.clock_out,
            r.clock_in && parseInt(r.clock_in) < 12 ? 'Shift 1' : 'Shift 2', formatMinutes(totalMin), calcOvertime(totalMin), calcRemarks(r.clock_in, r.clock_out),
            ].map(v => `"${v || ''}"`).join(',');
        });
        const blob = new Blob([hdr.join(',') + '\n' + rows.join('\n')], { type: 'text/csv' });
        const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'attendance.csv'; a.click();
    };

    // Import
    const parseCsvLine = (line: string): string[] => {
        const cells: string[] = []; let current = ''; let inQ = false;
        for (const ch of line) { if (ch === '"') { inQ = !inQ; continue; } if (ch === ',' && !inQ) { cells.push(current.trim()); current = ''; continue; } current += ch; }
        cells.push(current.trim()); return cells;
    };
    const handleImport = (file: File) => {
        const reader = new FileReader();
        reader.onload = async (e) => {
            const text = e.target?.result as string;
            const lines = text.split('\n').filter(l => l.trim());
            if (lines.length < 2) return;
            const headers = parseCsvLine(lines[0]).map(h => h.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''));
            const rows = lines.slice(1).map(l => parseCsvLine(l));
            const normalizeTime = (v: string) => {
                if (!v) return v;
                const t = v.trim();
                if (/^\d{1,2}:\d{2}$/.test(t)) return t + ':00';        // HH:MM → HH:MM:00
                if (/^\d{1,2}:\d{2}:\d{2}$/.test(t)) return t;          // HH:MM:SS → keep
                return t;
            };
            const parsed = rows.map(cells => {
                const obj: Record<string, unknown> = {};
                headers.forEach((h, i) => { if (h !== 'id') obj[h] = cells[i] ?? ''; });
                if (obj.date) obj.date = normalizeDate(obj.date as string);
                if (obj.clock_in) obj.clock_in = normalizeTime(obj.clock_in as string);
                if (obj.clock_out) obj.clock_out = normalizeTime(obj.clock_out as string);
                return obj;
            }).filter(o => Object.values(o).some(v => v !== ''));
            if (!parsed.length) return;
            const CHUNK = 1000; let imported = 0;
            const msgKey = 'attendance-import';
            message.open({ key: msgKey, type: 'loading', content: `Importing... 0/${parsed.length}`, duration: 0 });
            try {
                for (let i = 0; i < parsed.length; i += CHUNK) {
                    await attendancesApi.batchImport(parsed.slice(i, i + CHUNK));
                    imported += Math.min(CHUNK, parsed.length - i);
                    message.open({ key: msgKey, type: 'loading', content: `Importing... ${imported}/${parsed.length}`, duration: 0 });
                }
                message.destroy(msgKey);
                message.success(`✅ ${imported} data diimport`); fetchData();
            } catch { message.destroy(msgKey); message.error(`Gagal import`); if (imported > 0) fetchData(); }
        };
        reader.readAsText(file); return false;
    };

    const searchTerms = search.split('\n').map(t => t.trim().toLowerCase()).filter(Boolean);
    const filteredData = data.filter(r => {
        if (dateRange) {
            const d = dayjs(r.date);
            if (d.isBefore(dateRange[0], 'day') || d.isAfter(dateRange[1], 'day')) return false;
        }
        if (searchTerms.length === 0) return true;
        return searchTerms.some(s =>
            Object.values(r).some(v => String(v).toLowerCase().includes(s))
            || (divisiMap[r.jobdesc] || '').toLowerCase().includes(s)
        );
    }).sort((a, b) => b.id - a.id);

    const columns: any[] = [
        { title: 'Tanggal', dataIndex: 'date', key: 'date', width: 100, sorter: (a: any, b: any) => a.date?.localeCompare(b.date) },
        { title: 'NIK', dataIndex: 'nik', key: 'nik', width: 90 },
        { title: 'Name', dataIndex: 'name', key: 'name', width: 130, sorter: (a: any, b: any) => a.name?.localeCompare(b.name) },
        {
            title: 'Status', dataIndex: 'status_employee', key: 'emp_status', width: 120,
            filters: [{ text: 'Reguler', value: 'Reguler' }, { text: 'Tambahan', value: 'Tambahan' }],
            onFilter: (value: any, r: AttRecord) => getEmployeeStatus(r) === value,
            render: (_: any, r: AttRecord) => {
                const status = getEmployeeStatus(r);
                if (!canEditCompany) {
                    return status === 'Reguler' ? <Tag color="blue">Reguler</Tag> : status === 'Tambahan' ? <Tag color="orange">Tambahan</Tag> : status || '-';
                }
                return (
                    <Select
                        size="small"
                        value={status || undefined}
                        placeholder="-"
                        options={[
                            { label: 'Reguler', value: 'Reguler' },
                            { label: 'Tambahan', value: 'Tambahan' },
                        ]}
                        onChange={value => handleEmployeeStatusChange(r, value || '')}
                        style={{ width: 100 }}
                        popupMatchSelectWidth={false}
                    />
                );
            },
        },
        {
            title: 'Company', dataIndex: 'company', key: 'company', width: 110,
            filters: companyOptions.map(c => ({ text: c, value: c })),
            onFilter: (value: any, r: AttRecord) => r.company === value,
            render: (_: any, r: AttRecord) => {
                // Leader/Supervisor can set the company straight from the table
                if (canEditCompany) {
                    return (
                        <Select
                            size="small"
                            value={r.company || undefined}
                            placeholder="-"
                            options={companySelectOptions}
                            allowClear
                            onChange={(v) => handleCompanyChange(r, v || '')}
                            style={{ width: 88 }}
                            popupMatchSelectWidth={false}
                        />
                    );
                }
                const c = r.company;
                if (!c) return <span style={{ color: 'rgba(255,255,255,0.3)' }}>-</span>;
                const color = c === 'GTI' ? 'geekblue' : c === 'JC' ? 'purple' : c === 'ACI' ? 'cyan' : 'default';
                return <Tag color={color}>{c}</Tag>;
            },
        },
        {
            title: 'Brand', dataIndex: 'brand', key: 'brand', width: 140,
            filters: brandOptions,
            onFilter: (value: any, r: AttRecord) => r.brand === value,
            render: (_: any, r: AttRecord) => {
                if (canEditCompany) {
                    return (
                        <Select
                            size="small"
                            value={r.brand || undefined}
                            placeholder="-"
                            options={brandOptions}
                            allowClear
                            onChange={value => handleBrandChange(r, value || '')}
                            style={{ width: 120 }}
                            popupMatchSelectWidth={false}
                        />
                    );
                }
                return r.brand
                    ? <Tag color="gold">{r.brand}</Tag>
                    : <span style={{ color: 'rgba(255,255,255,0.3)' }}>-</span>;
            },
        },
        {
            title: 'Note', dataIndex: 'note', key: 'note', width: 220,
            render: (_: any, r: AttRecord) => canEditCompany ? (
                <Input
                    size="small"
                    value={noteDrafts[r.id] ?? r.note ?? ''}
                    placeholder="Tambahkan note"
                    onChange={event => setNoteDrafts(prev => ({ ...prev, [r.id]: event.target.value }))}
                    onPressEnter={event => {
                        event.currentTarget.blur();
                    }}
                    onBlur={() => {
                        const note = noteDrafts[r.id];
                        if (note !== undefined && note !== (r.note || '')) void handleNoteSave(r, note);
                    }}
                />
            ) : r.note || <span style={{ color: 'rgba(255,255,255,0.3)' }}>-</span>,
        },
        {
            title: 'Jobdesc', dataIndex: 'jobdesc', key: 'jobdesc', width: 130,
            filters: jobdescOptions.map(o => ({ text: o.label, value: o.value })),
            onFilter: (value: any, r: AttRecord) => r.jobdesc === value,
        },
        {
            title: 'Divisi', key: 'divisi', width: 100,
            filters: [{ text: 'Inbound', value: 'Inbound' }, { text: 'Inventory', value: 'Inventory' }, { text: 'Return', value: 'Return' }],
            onFilter: (value: any, r: AttRecord) => (divisiMap[r.jobdesc] || '') === value,
            render: (_: any, r: AttRecord) => {
                const d = divisiMap[r.jobdesc] || '-';
                const color = d === 'Inbound' ? 'blue' : d === 'Inventory' ? 'green' : d === 'Return' ? 'orange' : 'default';
                return <Tag color={color}>{d}</Tag>;
            },
        },
        { title: 'Clock In', dataIndex: 'clock_in', key: 'clock_in', width: 80 },
        { title: 'Clock Out', dataIndex: 'clock_out', key: 'clock_out', width: 85 },
        {
            title: 'Shift', key: 'shift', width: 75,
            render: (_: any, r: AttRecord) => {
                if (!r.clock_in) return '-';
                const hour = parseInt(r.clock_in.split(':')[0]);
                return hour < 12 ? <Tag color="cyan">Shift 1</Tag> : <Tag color="purple">Shift 2</Tag>;
            },
        },
        {
            title: 'Workhour', key: 'workhour', width: 85,
            sorter: (a: any, b: any) => calcWorkhourMin(a.clock_in, a.clock_out) - calcWorkhourMin(b.clock_in, b.clock_out),
            render: (_: any, r: AttRecord) => {
                const min = calcWorkhourMin(r.clock_in, r.clock_out);
                return min > 0 ? formatMinutes(min) : r.clock_out ? '0:00' : <Tag color="green">Active</Tag>;
            },
        },
        {
            title: 'Overtime', key: 'overtime', width: 85,
            render: (_: any, r: AttRecord) => {
                const min = calcWorkhourMin(r.clock_in, r.clock_out);
                if (!r.clock_out) return '-';
                const ot = calcOvertime(min);
                return ot !== '0:00' ? <Tag color="gold">{ot}</Tag> : '0:00';
            },
        },
        {
            title: 'Remarks', key: 'remarks', width: 100,
            filters: [
                { text: 'Normal', value: 'Normal' },
                { text: 'Overtime', value: 'Overtime' },
                { text: 'Anomaly', value: 'Anomaly' },
            ],
            onFilter: (value: any, r: AttRecord) => calcRemarks(r.clock_in, r.clock_out) === value,
            render: (_: any, r: AttRecord) => {
                const remark = calcRemarks(r.clock_in, r.clock_out);
                if (remark === '-') return <span style={{ color: 'rgba(255,255,255,0.3)' }}>-</span>;
                const color = remark === 'Normal' ? 'green' : remark === 'Overtime' ? 'gold' : 'red';
                return <Tag color={color}>{remark}</Tag>;
            },
        },
        {
            title: 'Approval', key: 'approval', width: 170,
            filters: [
                { text: 'Approved', value: 'Approved' },
                { text: 'Rejected', value: 'Rejected' },
                { text: 'Pending', value: 'Pending' },
            ],
            onFilter: (value: any, r: AttRecord) => {
                const remark = calcRemarks(r.clock_in, r.clock_out);
                const isAutoApproved = remark === 'Normal' && r.approval_status !== 'Rejected';
                if (value === 'Approved') return r.approval_status === 'Approved' || isAutoApproved;
                if (value === 'Rejected') return r.approval_status === 'Rejected';
                return !r.approval_status && !isAutoApproved;
            },
            render: (_: any, r: AttRecord) => {
                const remark = calcRemarks(r.clock_in, r.clock_out);
                // Auto-approve Normal records
                if (remark === 'Normal' && r.approval_status !== 'Rejected') {
                    return (
                        <Tag color="green">
                            <CheckCircleOutlined /> Approved
                        </Tag>
                    );
                }
                if (r.approval_status === 'Approved') {
                    return (
                        <Tooltip title={r.approval_note ? `Note: ${r.approval_note}` : 'Approved'}>
                            <Tag color="green" style={{ cursor: isSupervisor ? 'pointer' : 'default' }} onClick={isSupervisor ? () => handleApproveClick(r) : undefined}>
                                <CheckCircleOutlined /> Approved
                            </Tag>
                        </Tooltip>
                    );
                }
                if (r.approval_status === 'Rejected') {
                    return (
                        <Tooltip title="Rejected">
                            <Tag color="red" style={{ cursor: isSupervisor ? 'pointer' : 'default' }} onClick={isSupervisor ? () => handleApproveClick(r) : undefined}>
                                <CloseCircleOutlined /> Rejected
                            </Tag>
                        </Tooltip>
                    );
                }
                if (isSupervisor) {
                    return (
                        <Space size={4}>
                            <Button size="small" type="primary" icon={<CheckCircleOutlined />} onClick={() => handleApproveClick(r)} style={{ fontSize: 11 }}>Approve</Button>
                            <Button size="small" danger icon={<CloseCircleOutlined />} onClick={() => handleReject(r)} style={{ fontSize: 11 }}>Reject</Button>
                        </Space>
                    );
                }
                return <Tag color="orange">Pending</Tag>;
            },
        },
        {
            title: 'Actions', key: 'actions', width: 90, fixed: 'right' as const,
            render: (_: any, r: AttRecord) => (
                <Space size="small">
                    <Button size="small" icon={<EditOutlined />} onClick={() => handleEdit(r)} />
                    {canDelete && (
                        <Popconfirm title="Hapus?" onConfirm={() => handleDelete(r.id)}>
                            <Button size="small" danger icon={<DeleteOutlined />} />
                        </Popconfirm>
                    )}
                </Space>
            ),
        },
    ];

    const { filteredRows: tableFilteredData, onTableChange, hasColumnFilters } =
        useFilteredTableData(filteredData, columns);
    const hasActiveFilters = Boolean(dateRange || searchTerms.length || hasColumnFilters);
    const handleDeleteFiltered = async () => {
        await bulkDeleteIds(attendancesApi.bulkDelete, tableFilteredData.map(row => row.id));
        setSelectedKeys([]);
        fetchData();
    };

    return (
        <div style={{ padding: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <h2 style={{ margin: 0 }}>Attendance</h2>
                <Space wrap>
                    <DatePicker.RangePicker
                        value={dateRange}
                        onChange={(dates) => setDateRange(dates as [Dayjs, Dayjs] | null)}
                        format="DD/MM/YYYY"
                        placeholder={['Dari Tanggal', 'Sampai Tanggal']}
                        allowClear
                        style={{ background: 'rgba(255,255,255,0.05)', borderColor: 'rgba(255,255,255,0.15)' }}
                    />
                    <Button size="small" onClick={() => { const now = dayjs(); setDateRange([now.startOf('month'), now.endOf('month')]); }}>Bulan Ini</Button>
                    <Button size="small" onClick={() => { const prev = dayjs().subtract(1, 'month'); setDateRange([prev.startOf('month'), prev.endOf('month')]); }}>Bulan Lalu</Button>
                    {dateRange && <Button size="small" danger onClick={() => setDateRange(null)}>Reset</Button>}
                    <Popover trigger="click" placement="bottomRight" content={<div style={{ width: 280 }}><div style={{ marginBottom: 8, fontSize: 12, color: 'rgba(255,255,255,0.45)' }}>Masukkan keyword (satu per baris)</div><Input.TextArea value={search} onChange={e => setSearch(e.target.value)} placeholder={"Keyword 1\nKeyword 2\nKeyword 3"} autoSize={{ minRows: 4, maxRows: 10 }} style={{ marginBottom: 8 }} /><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><span style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)' }}>{searchTerms.length > 0 ? `${searchTerms.length} keyword aktif` : 'Tidak ada filter'}</span>{search && <Button size="small" danger onClick={() => setSearch('')}>Clear</Button>}</div></div>}><Badge count={searchTerms.length} size="small" offset={[-4, 4]}><Button icon={<SearchOutlined />}>{searchTerms.length > 0 ? `Search (${searchTerms.length})` : 'Search'}</Button></Badge></Popover>
                    <Button icon={<ReloadOutlined />} onClick={fetchData}>Refresh</Button>
                    <Upload accept=".csv" showUploadList={false} beforeUpload={handleImport}><Button icon={<UploadOutlined />}>Import</Button></Upload>
                    <Button icon={<DownloadOutlined />} onClick={() => downloadCsvTemplate(['date', 'nik', 'name', 'company', 'brand', 'note', 'status_employee', 'jobdesc', 'clock_in', 'clock_out', 'status'], 'Attendance_template')}>Template</Button>
                    <Button icon={<DownloadOutlined />} onClick={handleExport}>Export</Button>
                    <DeleteFilteredButton
                        title="Attendance"
                        count={tableFilteredData.length}
                        active={canDelete && hasActiveFilters}
                        onDelete={handleDeleteFiltered}
                    />
                    {canDelete && selectedKeys.length > 0 && (
                        <Popconfirm title={`Hapus ${selectedKeys.length} data?`} onConfirm={handleBulkDelete}>
                            <Button danger icon={<DeleteOutlined />}>Hapus ({selectedKeys.length})</Button>
                        </Popconfirm>
                    )}
                    {isSupervisor && selectedKeys.length > 0 && (
                        <>
                            <Button type="primary" icon={<CheckCircleOutlined />} onClick={handleBulkApprove} style={{ background: '#10b981', borderColor: '#10b981' }}>Approve All ({selectedKeys.length})</Button>
                            <Button danger icon={<CloseCircleOutlined />} onClick={handleBulkReject}>Reject All ({selectedKeys.length})</Button>
                        </>
                    )}
                    {isSupervisor && data.length > 0 && (
                        <Button danger icon={<ClearOutlined />} onClick={handleClearAll}>Clear All</Button>
                    )}
                </Space>
            </div>

            <Table
                rowKey="id" columns={columns} dataSource={tableFilteredData} loading={loading} size="small"
                scroll={{ x: 1420, y: 'calc(100vh - 280px)' }}
                pagination={{ defaultPageSize: 50, showTotal: (t) => `Total: ${t}`, showSizeChanger: true }}
                rowSelection={canDelete ? { selectedRowKeys: selectedKeys, onChange: (keys) => setSelectedKeys(keys as number[]) } : undefined}
                onChange={onTableChange}
                sortDirections={['descend', 'ascend']}
            />

            <Modal title="Edit Attendance" open={editModalOpen} onOk={handleSave} onCancel={() => setEditModalOpen(false)}>
                <Form form={editForm} layout="vertical">
                    <Form.Item name="date" label="Date"><Input /></Form.Item>
                    <Form.Item name="nik" label="NIK"><Input /></Form.Item>
                    <Form.Item name="name" label="Name"><Input /></Form.Item>
                    <Form.Item name="jobdesc" label="Jobdesc"><Select options={jobdescOptions} /></Form.Item>
                    <Form.Item name="company" label="Company"><Select options={companySelectOptions} allowClear placeholder="Pilih Company" disabled={!canEditCompany} /></Form.Item>
                    <Form.Item name="brand" label="Brand">
                        <Select options={brandOptions} allowClear placeholder="Pilih Brand" disabled={!canEditCompany} />
                    </Form.Item>
                    <Form.Item name="note" label="Note">
                        <Input.TextArea rows={3} placeholder="Tambahkan note" disabled={!canEditCompany} />
                    </Form.Item>
                    <Form.Item name="status_employee" label="Status Karyawan">
                        <Select
                            options={[
                                { label: 'Reguler', value: 'Reguler' },
                                { label: 'Tambahan', value: 'Tambahan' },
                            ]}
                            placeholder="Pilih Status"
                            disabled={!canEditCompany}
                        />
                    </Form.Item>
                    <Form.Item name="clock_in" label="Clock In"><Input /></Form.Item>
                    <Form.Item name="clock_out" label="Clock Out"><Input /></Form.Item>
                    <Form.Item name="status" label="Clock Status"><Input /></Form.Item>
                </Form>
            </Modal>

            {/* Approval Modal */}
            <Modal
                title="Approve Anomaly"
                open={approvalModalOpen}
                onCancel={() => setApprovalModalOpen(false)}
                onOk={handleApprove}
                okText="Approve"
                cancelText="Batal"
            >
                <div style={{ marginBottom: 12 }}>
                    <strong>{approvalRecord?.name}</strong> — {approvalRecord?.date}
                    <br />
                    <span style={{ color: 'rgba(255,255,255,0.5)' }}>
                        Clock In: {approvalRecord?.clock_in} | Clock Out: {approvalRecord?.clock_out}
                    </span>
                </div>
                <Input.TextArea
                    placeholder="Approval note (opsional)..."
                    value={approvalNote}
                    onChange={e => setApprovalNote(e.target.value)}
                    rows={3}
                />
                {isSupervisor && approvalRecord?.approval_status === 'Approved' && (
                    <Button
                        danger
                        size="small"
                        style={{ marginTop: 12 }}
                        onClick={() => { handleUnapprove(approvalRecord); setApprovalModalOpen(false); }}
                    >
                        Cabut Approval
                    </Button>
                )}
            </Modal>
        </div>
    );
}
