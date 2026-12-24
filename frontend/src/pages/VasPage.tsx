import { useState, useEffect, useCallback, useRef } from 'react';
import {
    Table, Button, Input, InputNumber, Space, Card, Typography, Tag, message,
    Popconfirm, Upload, Form, Modal, Row, Col, Badge, Select, DatePicker, Popover,
} from 'antd';
import {
    PlayCircleOutlined, CheckCircleOutlined, ReloadOutlined, SearchOutlined,
    EditOutlined, DeleteOutlined, DownloadOutlined, UploadOutlined, PlusOutlined,
    CloseOutlined, ClearOutlined, LoadingOutlined,
} from '@ant-design/icons';
import { vasApi, employeesApi } from '../api/client';
import { downloadCsvTemplate, normalizeDateTime, normalizeDate } from '../utils/csvTemplate';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import { useAuth } from '../contexts/AuthContext';
import { usePageActive } from '../contexts/ActivePageContext';
import DeleteFilteredButton from '../components/DeleteFilteredButton';
import useFilteredTableData from '../hooks/useFilteredTableData';
import { bulkDeleteIds } from '../utils/bulkDeleteIds';

const { Title, Text } = Typography;

interface TaskItem {
    brand: string;
    sku: string;
    vas_type: string;
    item_type: string;
}

interface ActiveTask {
    id: string;
    operator: string;
    startTime: string;
    startTs: number;
    expanded: boolean;
    items: TaskItem[];
    dbIds: number[];  // backend VAS record IDs for each item
    startedBy: string; // username of the account that started this task
}

export default function VasPage() {
    const { user } = useAuth();
    const pageActive = usePageActive();
    const isSupervisor = user?.role === 'supervisor';
    // ─── Data table state ───────────────────────
    const [data, setData] = useState<any[]>([]);
    const [loading, setLoading] = useState(false);
    const [search, setSearch] = useState('');
    const [selectedKeys, setSelectedKeys] = useState<React.Key[]>([]);
    const [dateRange, setDateRange] = useState<[Dayjs, Dayjs] | null>(null);

    // ─── Edit modal state ──────────────────────
    const [modalOpen, setModalOpen] = useState(false);
    const [editId, setEditId] = useState<number | null>(null);
    const editRecord = useRef<any>(null);
    const [form] = Form.useForm();

    // ─── Active tasks (multi-stopwatch) ────────
    const [activeTasks, setActiveTasks] = useState<ActiveTask[]>([]);
    const [elapsed, setElapsed] = useState<Record<string, number>>({});

    // ─── Qty finish modal ─────────────────────
    const [qtyModalTask, setQtyModalTask] = useState<ActiveTask | null>(null);
    const [finishQtys, setFinishQtys] = useState<number[]>([]);

    // ─── New task form ─────────────────────────
    const [swForm] = Form.useForm();

    // ─── Add SKU form (inline per task) ────────
    const [addSkuTaskId, setAddSkuTaskId] = useState<string | null>(null);
    const [addSkuForm] = Form.useForm();

    // ─── Employees for operator dropdown ────
    const [employees, setEmployees] = useState<any[]>([]);

    // Track which db IDs are already mapped to active tasks
    const activeDbIdsRef = useRef<Set<number>>(new Set());

    // ─── Data fetching ─────────────────────────
    const fetchData = useCallback(async (silent = false) => {
        if (!silent) setLoading(true);
        try {
            const [vasRes, empRes] = await Promise.all([vasApi.list(), employeesApi.list()]);
            const allData: any[] = vasRes.data || [];
            setData(allData);
            setEmployees((empRes.data || []).filter((e: any) => e.is_active !== 'Inactive'));

            // Reconstruct active tasks from running records not already tracked
            const runningRecords = allData.filter((r: any) => r.status === 'running' && !activeDbIdsRef.current.has(r.id));
            if (runningRecords.length > 0) {
                // Group by operator + start_time to reconstruct multi-SKU tasks
                const groups: Record<string, any[]> = {};
                runningRecords.forEach((r: any) => {
                    const key = `${r.operator}__${r.start_time}`;
                    if (!groups[key]) groups[key] = [];
                    groups[key].push(r);
                });
                const newTasks: ActiveTask[] = [];
                Object.values(groups).forEach((records: any[]) => {
                    const first = records[0];
                    const startTs = dayjs(first.start_time, 'YYYY-MM-DD HH:mm:ss').valueOf();
                    const dbIds = records.map((r: any) => r.id);
                    dbIds.forEach((id: number) => activeDbIdsRef.current.add(id));
                    newTasks.push({
                        id: `task_db_${first.id}`,
                        operator: first.operator,
                        startTime: first.start_time,
                        startTs: startTs,
                        expanded: false,
                        items: records.map((r: any) => ({
                            brand: r.brand,
                            sku: r.sku,
                            vas_type: r.vas_type,
                            item_type: r.item_type || 'Barang Jual',
                        })),
                        dbIds,
                        startedBy: first.updated_by || '',
                    });
                });
                if (newTasks.length > 0) {
                    setActiveTasks(prev => {
                        // Only add tasks whose IDs are not already in state
                        const existingIds = new Set(prev.map(t => t.id));
                        const toAdd = newTasks.filter(t => !existingIds.has(t.id));
                        return toAdd.length > 0 ? [...prev, ...toAdd] : prev;
                    });
                }
            }
        } catch {
            if (!silent) message.error('Gagal memuat data');
        } finally {
            if (!silent) setLoading(false);
        }
    }, []);

    useEffect(() => { fetchData(); }, [fetchData]);

    // Auto-refresh every 60 seconds (silent — no loading spinner)
    useEffect(() => {
        if (!pageActive) return;
        const interval = setInterval(() => { fetchData(true); }, 60000);
        return () => clearInterval(interval);
    }, [fetchData, pageActive]);

    // ─── Global timer for all active tasks ─────
    useEffect(() => {
        if (activeTasks.length === 0) return;
        const iv = setInterval(() => {
            const now = Date.now();
            const e: Record<string, number> = {};
            activeTasks.forEach(t => { e[t.id] = Math.floor((now - t.startTs) / 1000); });
            setElapsed(e);
        }, 1000);
        return () => clearInterval(iv);
    }, [activeTasks]);

    const formatElapsed = (sec: number) => {
        const h = Math.floor(sec / 3600);
        const m = Math.floor((sec % 3600) / 60);
        const s = sec % 60;
        return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    };

    // ─── Start new task ────────────────────────
    const handleStart = async () => {
        try {
            const vals = await swForm.validateFields();
            const now = dayjs();
            const startTime = now.format('YYYY-MM-DD HH:mm:ss');
            const dateStr = now.format('YYYY-MM-DD');

            // Save running record to backend immediately
            const record = {
                date: dateStr,
                start_time: startTime,
                end_time: '',
                brand: vals.brand,
                sku: vals.sku,
                vas_type: vals.vas_type,
                item_type: vals.item_type || 'Barang Jual',
                qty: 0,
                operator: vals.operator,
                status: 'running',
                updated_by: user?.username || '',
            };
            const res = await vasApi.create(record);
            const dbId = res.data?.id;
            if (dbId) activeDbIdsRef.current.add(dbId);

            const task: ActiveTask = {
                id: `task_${Date.now()}`,
                operator: vals.operator,
                startTime: startTime,
                startTs: Date.now(),
                expanded: false,
                items: [{ brand: vals.brand, sku: vals.sku, vas_type: vals.vas_type, item_type: vals.item_type || 'Barang Jual' }],
                dbIds: dbId ? [dbId] : [],
                startedBy: user?.username || '',
            };
            setActiveTasks(prev => [...prev, task]);
            swForm.resetFields();
            fetchData(true);
            message.success(`⏱ Task started — ${vals.operator} melakukan ${vals.vas_type}`);
        } catch {
            message.error('Isi Brand, SKU, VAS Type, dan Operator dulu!');
        }
    };

    // ─── Add SKU to existing task ──────────────
    const handleAddSku = async (taskId: string) => {
        try {
            const vals = await addSkuForm.validateFields();
            // Find the parent task to get operator + startTime
            const parentTask = activeTasks.find(t => t.id === taskId);
            if (!parentTask) return;

            // Save running record to backend
            const record = {
                date: dayjs(parentTask.startTime, 'YYYY-MM-DD HH:mm:ss').format('YYYY-MM-DD'),
                start_time: parentTask.startTime,
                end_time: '',
                brand: vals.brand,
                sku: vals.sku,
                vas_type: vals.vas_type,
                item_type: vals.item_type || 'Barang Jual',
                qty: 0,
                operator: parentTask.operator,
                status: 'running',
                updated_by: user?.username || '',
            };
            const res = await vasApi.create(record);
            const dbId = res.data?.id;
            if (dbId) activeDbIdsRef.current.add(dbId);

            setActiveTasks(prev => prev.map(t =>
                t.id === taskId
                    ? {
                        ...t,
                        items: [...t.items, { brand: vals.brand, sku: vals.sku, vas_type: vals.vas_type, item_type: vals.item_type || 'Barang Jual' }],
                        dbIds: [...t.dbIds, ...(dbId ? [dbId] : [])],
                    }
                    : t
            ));
            addSkuForm.resetFields();
            setAddSkuTaskId(null);
            fetchData(true);
            message.success('SKU ditambahkan ke task');
        } catch {
            message.error('Isi Brand, SKU, dan VAS Type!');
        }
    };

    // ─── Remove SKU item from task ─────────────
    const handleRemoveItem = async (taskId: string, itemIdx: number) => {
        const task = activeTasks.find(t => t.id === taskId);
        if (!task || task.items.length <= 1) return;
        // Delete the backend record for this item
        const dbId = task.dbIds[itemIdx];
        if (dbId) {
            try {
                await vasApi.remove(dbId);
                activeDbIdsRef.current.delete(dbId);
            } catch { /* ignore */ }
        }
        setActiveTasks(prev => prev.map(t => {
            if (t.id !== taskId) return t;
            return {
                ...t,
                items: t.items.filter((_, i) => i !== itemIdx),
                dbIds: t.dbIds.filter((_, i) => i !== itemIdx),
            };
        }));
        fetchData(true);
    };

    // ─── Toggle expand/collapse card ───────────
    const toggleExpand = (taskId: string) => {
        setActiveTasks(prev => prev.map(t =>
            t.id === taskId ? { ...t, expanded: !t.expanded } : t
        ));
    };

    // ─── Finish task → open qty modal ──────────
    const handleFinish = (task: ActiveTask) => {
        setQtyModalTask(task);
        setFinishQtys(task.items.map(() => 1));
    };

    // ─── Save after entering Qty ───────────────
    const handleSaveQty = async () => {
        if (!qtyModalTask) return;
        try {
            const endTime = dayjs().format('YYYY-MM-DD HH:mm:ss');

            // Update existing running records to completed
            for (let i = 0; i < qtyModalTask.items.length; i++) {
                const item = qtyModalTask.items[i];
                const qty = finishQtys[i] || 1;
                const dbId = qtyModalTask.dbIds[i];

                if (dbId) {
                    // Update existing running record
                    await vasApi.update(dbId, {
                        end_time: endTime,
                        qty,
                        status: 'completed',
                    });
                    activeDbIdsRef.current.delete(dbId);
                } else {
                    // Fallback: create new record if no dbId
                    await vasApi.create({
                        date: dayjs(qtyModalTask.startTime, 'YYYY-MM-DD HH:mm:ss').format('YYYY-MM-DD'),
                        start_time: qtyModalTask.startTime,
                        end_time: endTime,
                        brand: item.brand,
                        sku: item.sku,
                        vas_type: item.vas_type,
                        item_type: item.item_type,
                        qty,
                        operator: qtyModalTask.operator,
                        status: 'completed',
                    });
                }
            }

            message.success(`✅ ${qtyModalTask.operator} — ${qtyModalTask.items.length} SKU selesai!`);

            // Remove from active
            setActiveTasks(prev => prev.filter(t => t.id !== qtyModalTask.id));
            setQtyModalTask(null);
            fetchData(true);
        } catch (err: any) {
            message.error('Gagal menyimpan: ' + (err.response?.data?.error || ''));
        }
    };

    // ─── Cancel / remove active task ──────────
    const handleCancelTask = async (taskId: string) => {
        const task = activeTasks.find(t => t.id === taskId);
        if (task) {
            // Delete running records from backend
            for (const dbId of task.dbIds) {
                try {
                    await vasApi.remove(dbId);
                    activeDbIdsRef.current.delete(dbId);
                } catch { /* ignore */ }
            }
        }
        setActiveTasks(prev => prev.filter(t => t.id !== taskId));
        fetchData(true);
        message.info('Task dibatalkan');
    };

    // ─── Computed duration for table ──────────
    const computeDuration = (start: string, end: string) => {
        if (!start || !end) return '-';
        const s = dayjs(start, 'YYYY-MM-DD HH:mm:ss');
        const e = dayjs(end, 'YYYY-MM-DD HH:mm:ss');
        if (!s.isValid() || !e.isValid()) return '-';
        const diff = e.diff(s, 'second');
        if (diff < 0) return '-';
        const h = Math.floor(diff / 3600);
        const m = Math.floor((diff % 3600) / 60);
        const sec = diff % 60;
        return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
    };

    // ─── VAS type options ──────────────────────
    const vasTypeOptions = [
        { value: 'Barcode', label: 'Barcode' },
        { value: 'Repacking / relabeling', label: 'Repacking / relabeling' },
        { value: 'Assembly', label: 'Assembly' },
        { value: 'Disassembly', label: 'Disassembly' },
        { value: 'Bundling', label: 'Bundling' },
        { value: 'Additional QC', label: 'Additional QC' },
    ];

    // ─── Table columns ────────────────────────
    const columns = [
        { title: 'Date', dataIndex: 'date', key: 'date', width: 110, sorter: (a: any, b: any) => a.date?.localeCompare(b.date) },
        { title: 'Start Time', dataIndex: 'start_time', key: 'start_time', width: 170 },
        { title: 'End Time', dataIndex: 'end_time', key: 'end_time', width: 170 },
        {
            title: 'Duration', key: 'duration', width: 120,
            render: (_: any, r: any) => {
                if (r.status === 'running') {
                    return <Tag icon={<LoadingOutlined spin />} color="orange">Sedang Berjalan</Tag>;
                }
                return <Tag color="blue">{computeDuration(r.start_time, r.end_time)}</Tag>;
            },
        },
        { title: 'Brand', dataIndex: 'brand', key: 'brand', width: 100 },
        { title: 'SKU', dataIndex: 'sku', key: 'sku', width: 120 },
        { title: 'VAS Type', dataIndex: 'vas_type', key: 'vas_type', width: 120 },
        { title: 'Qty', dataIndex: 'qty', key: 'qty', width: 80, sorter: (a: any, b: any) => a.qty - b.qty },
        { title: 'Operator', dataIndex: 'operator', key: 'operator', width: 120 },
        { title: 'Item Type', dataIndex: 'item_type', key: 'item_type', width: 120, render: (v: string) => <Tag color={v === 'Gimmick' ? 'orange' : 'green'}>{v || 'Barang Jual'}</Tag> },
        {
            title: 'Status', dataIndex: 'status', key: 'status', width: 120,
            render: (v: string) => v === 'running'
                ? <Tag icon={<LoadingOutlined spin />} color="orange">Running</Tag>
                : <Tag color="green">Completed</Tag>,
            filters: [{ text: 'Running', value: 'running' }, { text: 'Completed', value: 'completed' }],
            onFilter: (value: any, record: any) => record.status === value,
        },
        {
            title: 'Actions', key: 'actions', width: 100, fixed: 'right' as const,
            render: (_: any, record: any) => (
                <Space>
                    {isSupervisor && (
                        <Button type="link" icon={<EditOutlined />} onClick={() => handleEdit(record)} />
                    )}
                    {isSupervisor && (
                        <Popconfirm title="Hapus data ini?" onConfirm={() => handleDelete(record.id)}>
                            <Button type="link" danger icon={<DeleteOutlined />} />
                        </Popconfirm>
                    )}
                </Space>
            ),
        },
    ];

    const searchTerms = search.split('\n').map(t => t.trim().toLowerCase()).filter(Boolean);

    const filteredData = data.filter((d: any) => {
        if (dateRange) {
            const dd = dayjs(d.date);
            if (dd.isBefore(dateRange[0], 'day') || dd.isAfter(dateRange[1], 'day')) return false;
        }
        if (searchTerms.length === 0) return true;
        return searchTerms.some(q => Object.values(d).some(v => String(v).toLowerCase().includes(q)));
    });

    const { filteredRows: tableFilteredData, onTableChange, hasColumnFilters } =
        useFilteredTableData(filteredData, columns);

    // ─── Edit modal ───────────────────────────
    const handleEdit = (record: any) => {
        setEditId(record.id);
        editRecord.current = record;
        setModalOpen(true);
    };

    const handleAddManual = () => {
        setEditId(null);
        editRecord.current = null;
        setModalOpen(true);
    };

    useEffect(() => {
        if (modalOpen) {
            if (editRecord.current) {
                form.setFieldsValue(editRecord.current);
            } else {
                form.resetFields();
            }
        }
    }, [modalOpen, form]);

    const handleSave = async () => {
        try {
            const vals = await form.validateFields();
            if (editId) {
                await vasApi.update(editId, vals);
                message.success('Data diupdate');
            } else {
                await vasApi.create(vals);
                message.success('Data ditambahkan');
            }
            setModalOpen(false);
            fetchData(true);
        } catch (err: any) {
            if (err.response) message.error('Error: ' + (err.response?.data?.error || ''));
        }
    };

    const handleDelete = async (id: number) => {
        await vasApi.remove(id);
        message.success('Data dihapus');
        fetchData(true);
    };

    const handleBulkDelete = async () => {
        await vasApi.bulkDelete(selectedKeys as number[]);
        message.success(`${selectedKeys.length} data dihapus`);
        setSelectedKeys([]);
        fetchData(true);
    };

    const handleClearAll = () => {
        Modal.confirm({
            title: '⚠️ Clear All Data',
            content: `Apakah Anda yakin ingin menghapus SEMUA ${data.length} data VAS? Tindakan ini tidak bisa dibatalkan!`,
            okText: 'Ya, Hapus Semua',
            okType: 'danger',
            cancelText: 'Batal',
            onOk: async () => {
                try {
                    await vasApi.sync([]);
                    message.success('Semua data VAS berhasil dihapus');
                    setSelectedKeys([]);
                    fetchData(true);
                } catch { message.error('Gagal menghapus semua data'); }
            },
        });
    };

    // ─── Export / Import CSV ──────────────────
    const handleExport = () => {
        if (tableFilteredData.length === 0) {
            message.warning('Tidak ada data VAS yang sesuai filter untuk diekspor');
            return;
        }

        const headers = ['date', 'start_time', 'end_time', 'duration', 'brand', 'sku', 'vas_type', 'qty', 'operator', 'item_type', 'status'];
        const csv = '\uFEFF' + headers.join(',') + '\n' +
            tableFilteredData.map(r => {
                const dur = computeDuration(r.start_time, r.end_time);
                return [r.date, r.start_time, r.end_time, dur, r.brand, r.sku, r.vas_type, r.qty, r.operator, r.item_type || 'Barang Jual', r.status || 'completed']
                    .map(v => `"${v ?? ''}"`).join(',');
            }).join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `vas_${dayjs().format('M-D-YYYY')}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const handleImport = (file: File) => {
        const reader = new FileReader();
        reader.onload = async (e) => {
            const text = e.target?.result as string;
            const lines = text.split('\n').filter(l => l.trim());
            if (lines.length < 2) { message.warning('CSV kosong atau hanya header'); return; }

            // Parse header row to build column index map
            const headers = lines[0].split(',').map(h => h.replace(/^"|"$/g, '').trim().toLowerCase());
            const colIdx = (name: string) => headers.indexOf(name);

            const rows = lines.slice(1).map(line => {
                const cols = line.split(',').map(c => c.replace(/^"|"$/g, '').trim());
                const get = (name: string, fallback = '') => {
                    const idx = colIdx(name);
                    return idx >= 0 && cols[idx] ? cols[idx] : fallback;
                };
                return {
                    date: normalizeDate(get('date')), start_time: normalizeDateTime(get('start_time')), end_time: normalizeDateTime(get('end_time')),
                    brand: get('brand'), sku: get('sku'), vas_type: get('vas_type'),
                    qty: parseInt(get('qty', '0')) || 0, operator: get('operator'),
                    item_type: get('item_type', 'Barang Jual'),
                };
            }).filter(obj => Object.values(obj).some(v => v !== '' && v !== 0 && v != null && v !== 'Barang Jual'));
            if (rows.length === 0) { message.warning('Tidak ada data valid'); return; }
            try {
                const CHUNK = 1000;
                let imported = 0;
                const msgKey = 'vas-import';
                message.open({ key: msgKey, type: 'loading', content: `Importing... 0/${rows.length}`, duration: 0 });
                for (let i = 0; i < rows.length; i += CHUNK) {
                    await vasApi.batchImport(rows.slice(i, i + CHUNK));
                    imported += Math.min(CHUNK, rows.length - i);
                    message.open({ key: msgKey, type: 'loading', content: `Importing... ${imported}/${rows.length}`, duration: 0 });
                }
                message.destroy(msgKey);
                message.success(`✅ ${imported} data imported`);
                fetchData(true);
            } catch { message.error('Import gagal'); }
        };
        reader.readAsText(file);
        return false;
    };

    // ─── Mini card styles ─────────────────────
    const miniCardStyle: React.CSSProperties = {
        background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
        border: '1px solid rgba(59,130,246,0.3)',
        borderRadius: 12,
        padding: '10px 16px',
        cursor: 'pointer',
        transition: 'all 0.3s ease',
        minWidth: 220,
    };

    const expandedCardStyle: React.CSSProperties = {
        background: 'linear-gradient(135deg, #0c1829 0%, #1a3a5c 100%)',
        border: '1px solid rgba(59,130,246,0.5)',
        borderRadius: 16,
        padding: '20px 24px',
        transition: 'all 0.3s ease',
        boxShadow: '0 8px 32px rgba(59,130,246,0.15)',
    };

    const hasActiveFilters = Boolean(dateRange || searchTerms.length || hasColumnFilters);
    const handleDeleteFiltered = async () => {
        await bulkDeleteIds(vasApi.bulkDelete, tableFilteredData.map(row => row.id));
        setSelectedKeys([]);
        fetchData(true);
    };

    return (
        <div>
            {/* ───── NEW TASK FORM ───── */}
            <Card style={{
                background: '#161b22', borderRadius: 16,
                border: '1px solid rgba(255,255,255,0.06)', marginBottom: 16,
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                    <PlayCircleOutlined style={{ color: '#22c55e', fontSize: 20 }} />
                    <Title level={5} style={{ margin: 0, color: '#fff' }}>Mulai Task VAS Baru</Title>
                </div>
                <Form form={swForm} layout="vertical">
                    <Row gutter={12} align="bottom">
                        <Col xs={12} md={4}>
                            <Form.Item name="brand" label="Brand" rules={[{ required: true }]} style={{ marginBottom: 0 }}>
                                <Input placeholder="Brand" />
                            </Form.Item>
                        </Col>
                        <Col xs={12} md={4}>
                            <Form.Item name="sku" label="SKU" rules={[{ required: true }]} style={{ marginBottom: 0 }}>
                                <Input placeholder="SKU" />
                            </Form.Item>
                        </Col>
                        <Col xs={12} md={4}>
                            <Form.Item name="vas_type" label="VAS Type" rules={[{ required: true }]} style={{ marginBottom: 0 }}>
                                <Select placeholder="Pilih jenis VAS" options={vasTypeOptions} />
                            </Form.Item>
                        </Col>
                        <Col xs={12} md={4}>
                            <Form.Item name="item_type" label="Item Type" rules={[{ required: true }]} style={{ marginBottom: 0 }}>
                                <Select placeholder="Item Type" options={[
                                    { value: 'Barang Jual', label: 'Barang Jual' },
                                    { value: 'Gimmick', label: 'Gimmick' },
                                ]} />
                            </Form.Item>
                        </Col>
                        <Col xs={12} md={4}>
                            <Form.Item name="operator" label="Operator" rules={[{ required: true }]} style={{ marginBottom: 0 }}>
                                <Select showSearch placeholder="Pilih operator" optionFilterProp="label" options={employees.map(e => ({ label: e.name, value: e.name }))} />
                            </Form.Item>
                        </Col>
                        <Col xs={24} md={4} style={{ display: 'flex', alignItems: 'flex-end' }}>
                            <Button
                                type="primary" icon={<PlayCircleOutlined />} onClick={handleStart}
                                block
                                style={{
                                    background: 'linear-gradient(135deg, #22c55e, #16a34a)',
                                    border: 'none', borderRadius: 10, height: 40, fontWeight: 700,
                                }}
                            >
                                START
                            </Button>
                        </Col>
                    </Row>
                </Form>
            </Card>

            {/* ───── ACTIVE TASKS (mini cards) ───── */}
            {activeTasks.length > 0 && (
                <div style={{ marginBottom: 16 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                        <Badge count={activeTasks.length} style={{ backgroundColor: '#3b82f6' }} />
                        <Text style={{ color: 'rgba(255,255,255,0.5)', fontWeight: 600 }}>Task sedang berjalan</Text>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                        {activeTasks.map(task => {
                            const sec = elapsed[task.id] || 0;
                            const isOwner = isSupervisor || user?.username === task.startedBy;
                            if (task.expanded) {
                                // ── Expanded card ──
                                return (
                                    <div key={task.id} style={{ ...expandedCardStyle, width: '100%' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                            <div>
                                                <Text style={{ color: '#60a5fa', fontWeight: 700, fontSize: 16 }}>
                                                    {task.operator}
                                                </Text>
                                                <Text style={{ color: 'rgba(255,255,255,0.4)', marginLeft: 8 }}>
                                                    — {task.items.length} SKU
                                                </Text>
                                                {!isOwner && (
                                                    <Tag color="default" style={{ marginLeft: 8, fontSize: 10 }}>oleh {task.startedBy}</Tag>
                                                )}
                                            </div>
                                            <Button type="text" icon={<CloseOutlined />}
                                                onClick={() => toggleExpand(task.id)}
                                                style={{ color: 'rgba(255,255,255,0.4)' }} />
                                        </div>

                                        <Row gutter={24} style={{ marginTop: 16 }} align="middle">
                                            <Col span={6} style={{ textAlign: 'center' }}>
                                                <div style={{
                                                    fontSize: 36, fontWeight: 800, fontFamily: "'JetBrains Mono', monospace",
                                                    color: '#60a5fa',
                                                    textShadow: '0 0 20px rgba(59,130,246,0.3)',
                                                }}>
                                                    {formatElapsed(sec)}
                                                </div>
                                                <Text style={{ color: 'rgba(255,255,255,0.3)', fontSize: 11 }}>
                                                    Started: {task.startTime}
                                                </Text>
                                            </Col>
                                            <Col span={12}>
                                                {/* SKU Items List */}
                                                <div style={{ maxHeight: 150, overflowY: 'auto' }}>
                                                    {task.items.map((item, idx) => (
                                                        <div key={idx} style={{
                                                            display: 'flex', alignItems: 'center', gap: 8,
                                                            padding: '5px 10px', marginBottom: 4, borderRadius: 8,
                                                            background: 'rgba(255,255,255,0.04)',
                                                            border: '1px solid rgba(255,255,255,0.06)',
                                                        }}>
                                                            <Tag color="blue" style={{ margin: 0, fontSize: 11 }}>{item.vas_type}</Tag>
                                                            <Tag color={item.item_type === 'Gimmick' ? 'orange' : 'green'} style={{ margin: 0, fontSize: 10 }}>{item.item_type}</Tag>
                                                            <Text style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12 }}>{item.brand}</Text>
                                                            <Text style={{ color: '#fff', fontSize: 12, fontWeight: 600 }}>{item.sku}</Text>
                                                            {isOwner && task.items.length > 1 && (
                                                                <Button type="text" size="small"
                                                                    icon={<CloseOutlined style={{ fontSize: 10 }} />}
                                                                    onClick={() => handleRemoveItem(task.id, idx)}
                                                                    style={{ color: 'rgba(255,255,255,0.25)', marginLeft: 'auto', padding: 0, width: 20, height: 20 }}
                                                                />
                                                            )}
                                                        </div>
                                                    ))}
                                                </div>

                                                {/* Add SKU inline form (only for owner) */}
                                                {isOwner && (addSkuTaskId === task.id ? (
                                                    <Form form={addSkuForm} layout="inline" style={{ marginTop: 8 }}>
                                                        <Form.Item name="brand" rules={[{ required: true }]} style={{ marginBottom: 0 }}>
                                                            <Input placeholder="Brand" size="small" style={{ width: 80 }} />
                                                        </Form.Item>
                                                        <Form.Item name="sku" rules={[{ required: true }]} style={{ marginBottom: 0 }}>
                                                            <Input placeholder="SKU" size="small" style={{ width: 100 }} />
                                                        </Form.Item>
                                                        <Form.Item name="vas_type" rules={[{ required: true }]} style={{ marginBottom: 0 }}>
                                                            <Select placeholder="VAS Type" size="small" style={{ width: 130 }} options={vasTypeOptions} />
                                                        </Form.Item>
                                                        <Form.Item name="item_type" rules={[{ required: true }]} style={{ marginBottom: 0 }}>
                                                            <Select placeholder="Item Type" size="small" style={{ width: 110 }} options={[
                                                                { value: 'Barang Jual', label: 'Barang Jual' },
                                                                { value: 'Gimmick', label: 'Gimmick' },
                                                            ]} />
                                                        </Form.Item>
                                                        <Button type="primary" size="small" icon={<PlusOutlined />}
                                                            onClick={() => handleAddSku(task.id)}
                                                            style={{ background: '#22c55e', border: 'none', borderRadius: 6 }}>
                                                            Add
                                                        </Button>
                                                        <Button type="text" size="small"
                                                            onClick={() => { setAddSkuTaskId(null); addSkuForm.resetFields(); }}
                                                            style={{ color: 'rgba(255,255,255,0.4)' }}>
                                                            Batal
                                                        </Button>
                                                    </Form>
                                                ) : (
                                                    <Button type="dashed" size="small" icon={<PlusOutlined />}
                                                        onClick={() => { setAddSkuTaskId(task.id); addSkuForm.resetFields(); }}
                                                        style={{ marginTop: 8, borderColor: 'rgba(255,255,255,0.15)', color: 'rgba(255,255,255,0.5)', borderRadius: 6 }}>
                                                        Tambah SKU lain
                                                    </Button>
                                                ))}
                                            </Col>
                                            <Col span={6} style={{ textAlign: 'right' }}>
                                                {isOwner ? (
                                                    <Space>
                                                        <Button
                                                            type="primary" icon={<CheckCircleOutlined />}
                                                            onClick={() => handleFinish(task)}
                                                            style={{
                                                                background: 'linear-gradient(135deg, #f59e0b, #d97706)',
                                                                border: 'none', borderRadius: 10, height: 40, fontWeight: 700,
                                                            }}
                                                        >
                                                            FINISH
                                                        </Button>
                                                        <Popconfirm title="Batalkan task ini?" onConfirm={() => handleCancelTask(task.id)}>
                                                            <Button danger style={{ borderRadius: 10, height: 40 }}>Cancel</Button>
                                                        </Popconfirm>
                                                    </Space>
                                                ) : (
                                                    <Tag color="default" style={{ fontSize: 12 }}>
                                                        Hanya {task.startedBy} yang bisa mengelola task ini
                                                    </Tag>
                                                )}
                                            </Col>
                                        </Row>
                                    </div>
                                );
                            }

                            // ── Mini card (collapsed) ──
                            return (
                                <div
                                    key={task.id}
                                    style={miniCardStyle}
                                    onClick={() => toggleExpand(task.id)}
                                >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                            <Text style={{ color: '#60a5fa', fontWeight: 700, fontSize: 13 }}
                                                ellipsis>
                                                {task.operator}
                                            </Text>
                                            <Text style={{ color: 'rgba(255,255,255,0.35)', fontSize: 12, marginLeft: 4 }}>
                                                — {task.items.length} SKU
                                            </Text>
                                        </div>
                                        <div style={{
                                            fontFamily: "'JetBrains Mono', monospace",
                                            color: '#60a5fa', fontWeight: 800, fontSize: 15,
                                            marginLeft: 12, whiteSpace: 'nowrap',
                                            textShadow: '0 0 10px rgba(59,130,246,0.3)',
                                        }}>
                                            {formatElapsed(sec)}
                                        </div>
                                    </div>
                                    <div style={{
                                        height: 2, borderRadius: 1, marginTop: 6,
                                        background: 'linear-gradient(90deg, #3b82f6, rgba(59,130,246,0.1))',
                                        animation: 'pulse 2s ease-in-out infinite',
                                    }} />
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* ───── QTY MODAL on FINISH ───── */}
            <Modal
                title="⏱ Finish — Masukkan Qty per SKU"
                open={!!qtyModalTask}
                onCancel={() => setQtyModalTask(null)}
                onOk={handleSaveQty}
                okText="Simpan Semua"
                width={520}
            >
                {qtyModalTask && (
                    <>
                        <div style={{ textAlign: 'center', marginBottom: 16 }}>
                            <Text style={{ color: '#60a5fa', fontWeight: 700 }}>{qtyModalTask.operator}</Text>
                            <Text style={{ color: 'rgba(255,255,255,0.4)' }}> — {qtyModalTask.items.length} SKU</Text>
                        </div>
                        <div style={{ textAlign: 'center', marginBottom: 16 }}>
                            <Text style={{ color: 'rgba(255,255,255,0.5)' }}>Duration: </Text>
                            <Tag color="blue" style={{ fontSize: 18, padding: '4px 12px' }}>
                                {formatElapsed(elapsed[qtyModalTask.id] || 0)}
                            </Tag>
                        </div>
                        <div style={{ maxHeight: 300, overflowY: 'auto' }}>
                            {qtyModalTask.items.map((item, idx) => (
                                <div key={idx} style={{
                                    display: 'flex', alignItems: 'center', gap: 12,
                                    padding: '10px 14px', marginBottom: 8, borderRadius: 10,
                                    background: 'rgba(255,255,255,0.04)',
                                    border: '1px solid rgba(255,255,255,0.08)',
                                }}>
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                            <Tag color="blue" style={{ margin: 0, fontSize: 11 }}>{item.vas_type}</Tag>
                                            <Text style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12 }}>{item.brand}</Text>
                                        </div>
                                        <Text style={{ color: '#fff', fontSize: 13, fontWeight: 600 }}>{item.sku}</Text>
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                        <Text style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12 }}>Qty:</Text>
                                        <InputNumber
                                            value={finishQtys[idx]}
                                            onChange={v => {
                                                const next = [...finishQtys];
                                                next[idx] = v || 1;
                                                setFinishQtys(next);
                                            }}
                                            min={1}
                                            size="small"
                                            style={{ width: 80 }}
                                            autoFocus={idx === 0}
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>
                    </>
                )}
            </Modal>

            {/* ───── DATA TABLE ───── */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <Title level={4} style={{ margin: 0, color: '#fff' }}>VAS Records</Title>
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
                    <Button icon={<ReloadOutlined />} onClick={() => fetchData()}>Refresh</Button>
                    <Button icon={<PlusOutlined />} onClick={handleAddManual}>Manual Add</Button>
                    <Upload accept=".csv" showUploadList={false} beforeUpload={handleImport as any}>
                        <Button icon={<UploadOutlined />}>Import</Button>
                    </Upload>
                    <Button icon={<DownloadOutlined />} onClick={() => downloadCsvTemplate(['date', 'start_time', 'end_time', 'brand', 'sku', 'vas_type', 'qty', 'operator', 'item_type'], 'VAS_template')}>Template</Button>
                    <Button icon={<DownloadOutlined />} onClick={handleExport}>Export</Button>
                    <DeleteFilteredButton
                        title="VAS"
                        count={tableFilteredData.length}
                        active={isSupervisor && hasActiveFilters}
                        onDelete={handleDeleteFiltered}
                    />
                    {isSupervisor && data.length > 0 && (
                        <Button danger icon={<ClearOutlined />} onClick={handleClearAll}>Clear All</Button>
                    )}
                </Space>
            </div>

            {isSupervisor && selectedKeys.length > 0 && (
                <Popconfirm title={`Hapus ${selectedKeys.length} data?`} onConfirm={handleBulkDelete}>
                    <Button danger style={{ marginBottom: 12 }}><DeleteOutlined /> Hapus {selectedKeys.length} data</Button>
                </Popconfirm>
            )}

            {/* ───── SUMMARY CARDS ───── */}
            {(() => {
                const completed = filteredData.filter((d: any) => d.status === 'completed');
                const totalQty = completed.reduce((sum: number, d: any) => sum + (d.qty || 0), 0);
                const uniqueOps = new Set(completed.map((d: any) => d.operator).filter(Boolean));
                const totalMp = uniqueOps.size;
                const avg = totalMp > 0 ? (totalQty / totalMp).toFixed(1) : '0';
                return (
                    <div style={{ display: 'flex', gap: 16, marginBottom: 16, flexWrap: 'wrap' }}>
                        <div style={{
                            background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
                            borderRadius: 12, padding: '14px 24px', minWidth: 160, flex: 1,
                        }}>
                            <div style={{ color: 'rgba(255,255,255,0.7)', fontSize: 12, marginBottom: 4 }}>Total Qty</div>
                            <div style={{ color: '#fff', fontSize: 28, fontWeight: 700 }}>{totalQty.toLocaleString()}</div>
                        </div>
                        <div style={{
                            background: 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
                            borderRadius: 12, padding: '14px 24px', minWidth: 160, flex: 1,
                        }}>
                            <div style={{ color: 'rgba(255,255,255,0.7)', fontSize: 12, marginBottom: 4 }}>Total MP (Operator)</div>
                            <div style={{ color: '#fff', fontSize: 28, fontWeight: 700 }}>{totalMp}</div>
                        </div>
                        <div style={{
                            background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                            borderRadius: 12, padding: '14px 24px', minWidth: 160, flex: 1,
                        }}>
                            <div style={{ color: 'rgba(255,255,255,0.7)', fontSize: 12, marginBottom: 4 }}>Rata-rata Qty/MP</div>
                            <div style={{ color: '#fff', fontSize: 28, fontWeight: 700 }}>{avg}</div>
                        </div>
                    </div>
                );
            })()}

            <Table
                dataSource={tableFilteredData}
                columns={columns}
                rowKey="id"
                loading={loading}
                size="small"
                scroll={{ x: 1200, y: 'calc(100vh - 280px)' }}
                pagination={{ defaultPageSize: 20, showSizeChanger: true, showTotal: t => `Total ${t} data` }}
                rowSelection={isSupervisor ? { selectedRowKeys: selectedKeys, onChange: setSelectedKeys } : undefined}
                onChange={onTableChange}
            />

            {/* ───── EDIT MODAL ───── */}
            <Modal
                title={editId ? 'Edit VAS' : 'Tambah VAS (Manual)'}
                open={modalOpen}
                onCancel={() => setModalOpen(false)}
                onOk={handleSave}
                width={520}
            >
                <Form form={form} layout="vertical">
                    <Form.Item name="date" label="Date" rules={[{ required: true }]}><Input placeholder="M/D/YYYY" /></Form.Item>
                    <Form.Item name="start_time" label="Start Time"><Input placeholder="M/D/YYYY HH:mm:ss" /></Form.Item>
                    <Form.Item name="end_time" label="End Time"><Input placeholder="M/D/YYYY HH:mm:ss" /></Form.Item>
                    <Form.Item name="brand" label="Brand"><Input /></Form.Item>
                    <Form.Item name="sku" label="SKU"><Input /></Form.Item>
                    <Form.Item name="vas_type" label="VAS Type"><Select placeholder="Pilih jenis VAS" options={vasTypeOptions} /></Form.Item>
                    <Form.Item name="item_type" label="Item Type"><Select placeholder="Item Type" options={[
                        { value: 'Barang Jual', label: 'Barang Jual' },
                        { value: 'Gimmick', label: 'Gimmick' },
                    ]} /></Form.Item>
                    <Form.Item name="qty" label="Qty"><InputNumber style={{ width: '100%' }} min={1} /></Form.Item>
                    <Form.Item name="operator" label="Operator"><Select showSearch optionFilterProp="label" options={employees.map(e => ({ label: e.name, value: e.name }))} /></Form.Item>
                </Form>
            </Modal>

            {/* pulse animation */}
            <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.4; }
        }
      `}</style>
        </div>
    );
}
