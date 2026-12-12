import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Table, Button, Input, Space, Modal, Form, InputNumber, Tag, message, Popconfirm, Upload, Select, DatePicker, Popover, Badge } from 'antd';
import {
    PlusOutlined, ReloadOutlined, SearchOutlined, EditOutlined, DeleteOutlined,
    DownloadOutlined, UploadOutlined, ClearOutlined, MinusCircleOutlined,
} from '@ant-design/icons';
import { arrivalsApi, transactionsApi, employeesApi } from '../api/client';
import { downloadCsvTemplate, normalizeDateTime, normalizeDate } from '../utils/csvTemplate';
import DeleteFilteredButton from '../components/DeleteFilteredButton';
import useFilteredTableData from '../hooks/useFilteredTableData';
import { bulkDeleteIds } from '../utils/bulkDeleteIds';
import { useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import { useAuth } from '../contexts/AuthContext';
import { usePageActive } from '../contexts/ActivePageContext';

export default function ArrivalsPage() {
    const { user } = useAuth();
    const pageActive = usePageActive();
    const isSupervisor = user?.role === 'supervisor';
    const [searchParams] = useSearchParams();
    const [data, setData] = useState<any[]>([]);
    const [transData, setTransData] = useState<any[]>([]);
    const [loading, setLoading] = useState(false);
    const [search, setSearch] = useState(searchParams.get('search') || '');
    const [modalOpen, setModalOpen] = useState(false);
    const [editId, setEditId] = useState<number | null>(null);
    const [selectedKeys, setSelectedKeys] = useState<React.Key[]>([]);
    const [dateRange, setDateRange] = useState<[Dayjs, Dayjs] | null>(null);
    const [employees, setEmployees] = useState<any[]>([]);
    const [form] = Form.useForm();

    // Fetch arrivals + transactions data
    const fetchAll = useCallback(async (silent = false) => {
        if (!silent) setLoading(true);
        try {
            const [aRes, tRes, eRes] = await Promise.all([
                arrivalsApi.list(), 
                transactionsApi.list(),
                employeesApi.list()
            ]);
            const arrivals = aRes.data || [];
            arrivals.sort((a: any, b: any) => b.id - a.id);
            setData(arrivals);
            setTransData(tRes.data || []);
            setEmployees(eRes.data || []);
        } catch {
            if (!silent) message.error('Gagal memuat data');
        } finally {
            if (!silent) setLoading(false);
        }
    }, []);

    useEffect(() => { fetchAll(); }, [fetchAll]);

    // Auto-refresh every 60 seconds (silent — no loading spinner)
    useEffect(() => {
        if (!pageActive) return;
        const interval = setInterval(() => { fetchAll(true); }, 60000);
        return () => clearInterval(interval);
    }, [fetchAll, pageActive]);

    // Build lookup: receipt_no → { receiveQty, putawayQty, firstReceiveTime, lastPutawayTime } from transactions
    const txLookup = useMemo(() => {
        const map: Record<string, { receiveQty: number; putawayQty: number; firstReceiveTime: string | null; lastPutawayTime: string | null }> = {};
        transData.forEach((tx: any) => {
            const key = (tx.receipt_no || '').trim().toLowerCase();
            if (!key) return;
            if (!map[key]) map[key] = { receiveQty: 0, putawayQty: 0, firstReceiveTime: null, lastPutawayTime: null };
            const qty = parseInt(tx.qty) || 0;
            const type = (tx.operate_type || '').trim().toLowerCase();
            const txTime = tx.time_transaction || '';
            if (type === 'receive' || type === 'receiving') {
                map[key].receiveQty += qty;
                if (txTime && (!map[key].firstReceiveTime || txTime < map[key].firstReceiveTime!)) {
                    map[key].firstReceiveTime = txTime;
                }
            } else if (type === 'putaway') {
                map[key].putawayQty += qty;
                if (txTime && (!map[key].lastPutawayTime || txTime > map[key].lastPutawayTime!)) {
                    map[key].lastPutawayTime = txTime;
                }
            }
        });
        return map;
    }, [transData]);

    // Compute enriched data with Receive Qty, Putaway Qty, Pending Qty, First Receive, Last Putaway, Status
    const enrichedData = useMemo(() => {
        return data.map((row: any) => {
            const key = (row.receipt_no || '').trim().toLowerCase();
            const tx = txLookup[key] || { receiveQty: 0, putawayQty: 0, firstReceiveTime: null, lastPutawayTime: null };
            const poQty = parseInt(row.po_qty) || 0;
            const receiveQty = tx.receiveQty;
            const putawayQty = tx.putawayQty;
            const pendingQty = Math.abs(receiveQty - poQty);

            let status = 'Pending Receive';
            if (receiveQty === poQty && putawayQty === poQty) {
                status = 'Completed';
            } else if (receiveQty === poQty && putawayQty !== poQty) {
                status = 'Pending Putaway';
            }

            return {
                ...row,
                item_type: row.item_type || 'Barang Jual',
                receive_qty: receiveQty,
                putaway_qty: putawayQty,
                pending_qty: pendingQty,
                first_receive: tx.firstReceiveTime || '-',
                last_putaway: tx.lastPutawayTime || '-',
                status,
            };
        });
    }, [data, txLookup]);

    // Filter by date range and search (multi-keyword, separated by newline)
    const searchTerms = useMemo(() =>
        search.split('\n').map(t => t.trim().toLowerCase()).filter(Boolean),
    [search]);

    const filteredData = useMemo(() => {
        let result = enrichedData;
        if (dateRange) {
            result = result.filter((d: any) => {
                if (!d.date) return true;
                const dd = dayjs(d.date);
                return !dd.isBefore(dateRange[0], 'day') && !dd.isAfter(dateRange[1], 'day');
            });
        }
        if (searchTerms.length === 0) return result;
        return result.filter((d: any) =>
            searchTerms.some(q => Object.values(d).some(v => String(v).toLowerCase().includes(q)))
        );
    }, [enrichedData, searchTerms, dateRange]);

    // Status color
    const statusColor = (s: string) => {
        if (s === 'Completed') return 'green';
        if (s === 'Pending Putaway') return 'orange';
        return 'red';
    };

    const columns = [
        { title: 'Tgl Kedatangan', dataIndex: 'date', key: 'date', width: 120, sorter: (a: any, b: any) => a.date?.localeCompare(b.date) },
        { title: 'Jadwal Kedatangan', dataIndex: 'scheduled_arrival_time', key: 'scheduled_arrival_time', width: 130 },
        { title: 'Waktu Kedatangan', dataIndex: 'arrival_time', key: 'arrival_time', width: 90 },
        { title: 'Brand', dataIndex: 'brand', key: 'brand', width: 100 },
        {
            title: 'Item Type', dataIndex: 'item_type', key: 'item_type', width: 110,
            render: (v: string) => {
                const color = v === 'ATK' ? 'blue' : v === 'Gimmick' ? 'purple' : 'green';
                return <Tag color={color}>{v || 'Barang Jual'}</Tag>;
            },
            filters: [{ text: 'ATK', value: 'ATK' }, { text: 'Barang Jual', value: 'Barang Jual' }, { text: 'Gimmick', value: 'Gimmick' }],
            onFilter: (value: any, record: any) => (record.item_type || 'Barang Jual') === value,
        },
        { title: 'Receipt No', dataIndex: 'receipt_no', key: 'receipt_no', width: 120 },
        { title: 'PO No', dataIndex: 'po_no', key: 'po_no', width: 120 },
        { title: 'Supplier', dataIndex: 'supplier', key: 'supplier', width: 130 },
        { title: 'Plan Qty', dataIndex: 'plan_qty', key: 'plan_qty', width: 90, sorter: (a: any, b: any) => a.plan_qty - b.plan_qty },
        { title: 'PO Qty', dataIndex: 'po_qty', key: 'po_qty', width: 90, sorter: (a: any, b: any) => a.po_qty - b.po_qty },
        { title: 'Receive Qty', dataIndex: 'receive_qty', key: 'receive_qty', width: 100, render: (v: number) => <span style={{ color: '#60a5fa' }}>{v.toLocaleString()}</span> },
        { title: 'Putaway Qty', dataIndex: 'putaway_qty', key: 'putaway_qty', width: 100, render: (v: number) => <span style={{ color: '#a78bfa' }}>{v.toLocaleString()}</span> },
        { title: 'Pending Qty', dataIndex: 'pending_qty', key: 'pending_qty', width: 100, render: (v: number) => v > 0 ? <span style={{ color: '#f87171', fontWeight: 600 }}>{v}</span> : <span style={{ color: '#4ade80' }}>0</span> },
        {
            title: 'Selesai Unloading', dataIndex: 'finish_unloading_time', key: 'finish_unloading_time', width: 160,
            render: (v: string) => v && v !== '-' ? <span style={{ color: '#34d399' }}>{v}</span> : <span style={{ color: 'rgba(255,255,255,0.3)' }}>-</span>
        },
        { title: 'First Receive', dataIndex: 'first_receive', key: 'first_receive', width: 160, render: (v: string) => <span style={{ color: v === '-' ? 'rgba(255,255,255,0.3)' : '#60a5fa' }}>{v}</span> },
        { title: 'Last Putaway', dataIndex: 'last_putaway', key: 'last_putaway', width: 160, render: (v: string) => <span style={{ color: v === '-' ? 'rgba(255,255,255,0.3)' : '#a78bfa' }}>{v}</span> },
        { title: 'Operator', dataIndex: 'operator', key: 'operator', width: 120 },
        { title: 'Note', dataIndex: 'note', key: 'note', width: 150, ellipsis: true },
        {
            title: 'Status', dataIndex: 'status', key: 'status', width: 140,
            render: (s: string) => <Tag color={statusColor(s)}>{s}</Tag>,
            filters: [
                { text: 'Completed', value: 'Completed' },
                { text: 'Pending Putaway', value: 'Pending Putaway' },
                { text: 'Pending Receive', value: 'Pending Receive' },
            ],
            onFilter: (value: any, record: any) => record.status === value,
        },
        {
            title: 'Status Jadwal', key: 'schedule_status', width: 130,
            render: (_: any, r: any) => {
                const hasSchedule = r.scheduled_arrival_time && r.scheduled_arrival_time.trim() && r.scheduled_arrival_time !== '-';
                return hasSchedule
                    ? <Tag color="blue">Terjadwal</Tag>
                    : <Tag color="default">Tidak Terjadwal</Tag>;
            },
            filters: [{ text: 'Terjadwal', value: 'terjadwal' }, { text: 'Tidak Terjadwal', value: 'tidak' }],
            onFilter: (value: any, record: any) => {
                const has = record.scheduled_arrival_time && record.scheduled_arrival_time.trim() && record.scheduled_arrival_time !== '-';
                return value === 'terjadwal' ? !!has : !has;
            },
        },
        {
            title: 'Status Kedatangan', key: 'arrival_status', width: 140,
            render: (_: any, r: any) => {
                const sched = r.scheduled_arrival_time?.trim();
                const actual = r.arrival_time?.trim();
                if (!sched || sched === '-') return <Tag color="default">Tidak Terjadwal</Tag>;
                if (!actual || actual === '-') return <Tag color="orange">Belum Tiba</Tag>;
                return actual <= sched
                    ? <Tag color="green">Tepat Waktu</Tag>
                    : <Tag color="red">Terlambat</Tag>;
            },
            filters: [
                { text: 'Tepat Waktu', value: 'tepat' },
                { text: 'Terlambat', value: 'terlambat' },
                { text: 'Tidak Terjadwal', value: 'tidak' },
                { text: 'Belum Tiba', value: 'belum' },
            ],
            onFilter: (value: any, record: any) => {
                const sched = record.scheduled_arrival_time?.trim();
                const actual = record.arrival_time?.trim();
                if (!sched || sched === '-') return value === 'tidak';
                if (!actual || actual === '-') return value === 'belum';
                return value === 'tepat' ? actual <= sched : (value === 'terlambat' ? actual > sched : false);
            },
        },
        {
            title: 'Kingdee Status', dataIndex: 'kingdee_status', key: 'kingdee_status', width: 120,
            render: (v: string) => v ? <Tag color={v === 'Done' ? 'green' : 'orange'}>{v}</Tag> : '-',
            filters: [{ text: 'Done', value: 'Done' }, { text: 'Pending', value: 'Pending' }],
            onFilter: (value: any, r: any) => r.kingdee_status === value,
        },
        { title: 'Date Publish DO', dataIndex: 'date_publish_do', key: 'date_publish_do', width: 130 },
        { title: 'Remarks Publish DO', dataIndex: 'remarks_publish_do', key: 'remarks_publish_do', width: 170, ellipsis: true },
        {
            title: 'Inbound Paperwork SLA (day)', key: 'sla_days', width: 190,
            render: (_: any, r: any) => {
                const arrival = r.date;
                const publishDO = r.date_publish_do;
                if (!arrival || !publishDO || publishDO === '-') return <span style={{ color: 'rgba(255,255,255,0.3)' }}>-</span>;
                const diff = dayjs(publishDO).diff(dayjs(arrival), 'day');
                return <Tag color={diff <= 1 ? 'green' : diff <= 3 ? 'orange' : 'red'}>{diff} hari</Tag>;
            },
        },
        {
            title: 'Urgensi', dataIndex: 'urgensi', key: 'urgensi', width: 100,
            render: (v: string) => v === 'YA'
                ? <Tag color="red">YA</Tag>
                : v === 'TIDAK' ? <Tag color="green">TIDAK</Tag> : '-',
            filters: [{ text: 'YA', value: 'YA' }, { text: 'TIDAK', value: 'TIDAK' }],
            onFilter: (value: any, r: any) => r.urgensi === value,
        },
        {
            title: 'Updated By', dataIndex: 'updated_by', key: 'updated_by', width: 120,
            render: (v: string) => v
                ? <span style={{ color: 'rgba(255,255,255,0.45)', fontSize: 12, fontStyle: 'italic' }}>{v}</span>
                : <span style={{ color: 'rgba(255,255,255,0.2)', fontSize: 11 }}>—</span>,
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

    // Track record to edit
    const editRecord = useRef<any>(null);

    // Add / Edit
    const handleAdd = () => {
        setEditId(null);
        editRecord.current = null;
        setModalOpen(true);
    };

    const handleEdit = (record: any) => {
        setEditId(record.id);
        editRecord.current = record;
        setModalOpen(true);
    };

    // Set form values when modal opens
    useEffect(() => {
        if (modalOpen) {
            if (editRecord.current) {
                const rec = { ...editRecord.current };
                // Convert date/time strings to dayjs for DatePickers
                rec.date = rec.date ? (dayjs(rec.date).isValid() ? dayjs(rec.date) : null) : null;
                rec.arrival_time = rec.arrival_time && rec.arrival_time !== '-' ? (dayjs(rec.arrival_time).isValid() ? dayjs(rec.arrival_time) : null) : null;
                rec.scheduled_arrival_time = rec.scheduled_arrival_time && rec.scheduled_arrival_time !== '-' ? (dayjs(rec.scheduled_arrival_time).isValid() ? dayjs(rec.scheduled_arrival_time) : null) : null;
                rec.finish_unloading_time = rec.finish_unloading_time && rec.finish_unloading_time !== '-' ? (dayjs(rec.finish_unloading_time).isValid() ? dayjs(rec.finish_unloading_time) : null) : null;
                rec.date_publish_do = rec.date_publish_do && rec.date_publish_do !== '-' ? (dayjs(rec.date_publish_do).isValid() ? dayjs(rec.date_publish_do) : null) : null;
                form.setFieldsValue(rec);
            } else {
                form.resetFields();
                form.setFieldsValue({
                    date: dayjs(),
                    arrival_time: dayjs(),
                    entries: [{ receipt_no: '', po_no: '', po_qty: 0 }],
                });
            }
        }
    }, [modalOpen, form]);

    // Auto-deduplicate receipt_no: if it already exists, append -2, -3, etc.
    const deduplicateReceiptNo = (receiptNo: string, excludeId?: number): string => {
        if (!receiptNo) return receiptNo;
        const existing = new Set(
            data
                .filter((d: any) => !excludeId || d.id !== excludeId)
                .map((d: any) => (d.receipt_no || '').trim().toLowerCase())
        );
        const base = receiptNo.trim();
        if (!existing.has(base.toLowerCase())) return base;
        let suffix = 2;
        while (existing.has(`${base}-${suffix}`.toLowerCase())) {
            suffix++;
        }
        return `${base}-${suffix}`;
    };

    const handleSave = async () => {
        try {
            const vals = await form.validateFields();
            // Convert DatePicker dayjs values back to strings
            const toDateStr = (v: any, fmt: string) => v && typeof v === 'object' && v.format ? v.format(fmt) : (v || '');
            vals.date = toDateStr(vals.date, 'YYYY-MM-DD');
            vals.arrival_time = toDateStr(vals.arrival_time, 'YYYY-MM-DD HH:mm:ss');
            vals.scheduled_arrival_time = toDateStr(vals.scheduled_arrival_time, 'YYYY-MM-DD HH:mm:ss');
            vals.finish_unloading_time = toDateStr(vals.finish_unloading_time, 'YYYY-MM-DD HH:mm:ss');
            vals.date_publish_do = toDateStr(vals.date_publish_do, 'YYYY-MM-DD');
            if (editId) {
                // Deduplicate receipt_no (exclude current record)
                vals.receipt_no = deduplicateReceiptNo(vals.receipt_no, editId);
                await arrivalsApi.update(editId, vals);
                message.success('Data diupdate');
            } else {
                // Add mode: create one record per entry, deduplicate each receipt_no
                const { entries, ...commonFields } = vals;
                const entryList = entries || [{ receipt_no: vals.receipt_no, po_no: vals.po_no, po_qty: vals.po_qty }];

                // Track newly added receipt_nos within this batch too
                const usedInBatch = new Set(
                    data.map((d: any) => (d.receipt_no || '').trim().toLowerCase())
                );
                const deduplicatedEntries = entryList.map((entry: any) => {
                    const base = (entry.receipt_no || '').trim();
                    let finalNo = base;
                    if (usedInBatch.has(base.toLowerCase())) {
                        let suffix = 2;
                        while (usedInBatch.has(`${base}-${suffix}`.toLowerCase())) {
                            suffix++;
                        }
                        finalNo = `${base}-${suffix}`;
                    }
                    usedInBatch.add(finalNo.toLowerCase());
                    return { ...entry, receipt_no: finalNo };
                });

                // Split plan_qty evenly across entries (integer math, no decimals)
                const totalPlanQty = parseInt(commonFields.plan_qty) || 0;
                const entryCount = deduplicatedEntries.length;
                const basePlanQty = entryCount > 0 ? Math.floor(totalPlanQty / entryCount) : totalPlanQty;
                const remainder = entryCount > 0 ? totalPlanQty - basePlanQty * entryCount : 0;

                const promises = deduplicatedEntries.map((entry: any, idx: number) =>
                    arrivalsApi.create({
                        ...commonFields,
                        receipt_no: entry.receipt_no,
                        po_no: entry.po_no,
                        po_qty: entry.po_qty,
                        plan_qty: basePlanQty + (idx < remainder ? 1 : 0),
                    })
                );
                await Promise.all(promises);

                // Show renamed entries in message
                const renamed = deduplicatedEntries.filter((e: any, i: number) => e.receipt_no !== entryList[i].receipt_no);
                if (renamed.length > 0) {
                    message.info(`Receipt No duplikat di-rename: ${renamed.map((e: any) => e.receipt_no).join(', ')}`);
                }
                message.success(`${deduplicatedEntries.length} data berhasil ditambahkan`);
            }
            setModalOpen(false);
            fetchAll(true);
        } catch (err: any) {
            if (err.response) message.error('Error: ' + (err.response?.data?.error || 'Unknown'));
        }
    };

    const handleDelete = async (id: number) => {
        await arrivalsApi.remove(id);
        message.success('Data dihapus');
        fetchAll(true);
    };

    const handleBulkDelete = async () => {
        await arrivalsApi.bulkDelete(selectedKeys as number[]);
        message.success(`${selectedKeys.length} data dihapus`);
        setSelectedKeys([]);
        fetchAll(true);
    };

    const handleClearAll = () => {
        Modal.confirm({
            title: '⚠️ Clear All Data',
            content: `Apakah Anda yakin ingin menghapus SEMUA ${data.length} data Inbound Arrival? Tindakan ini tidak bisa dibatalkan!`,
            okText: 'Ya, Hapus Semua',
            okType: 'danger',
            cancelText: 'Batal',
            onOk: async () => {
                try {
                    await arrivalsApi.sync([]);
                    message.success('Semua data Inbound Arrival berhasil dihapus');
                    setSelectedKeys([]);
                    fetchAll(true);
                } catch { message.error('Gagal menghapus semua data'); }
            },
        });
    };

    // CSV Export — includes all columns including auto-calculated ones
    // Uses filteredData so export matches what's shown on screen (respects date range & search filters)
    const handleExport = () => {
        const headers = ['date', 'scheduled_arrival_time', 'arrival_time', 'finish_unloading_time', 'brand', 'item_type', 'receipt_no', 'po_no', 'supplier', 'plan_qty', 'po_qty', 'receive_qty', 'putaway_qty', 'pending_qty', 'first_receive', 'last_putaway', 'kingdee_status', 'date_publish_do', 'remarks_publish_do', 'inbound_paperwork_sla_day', 'urgensi', 'operator', 'note', 'status'];
        const csv = '\uFEFF' + headers.join(',') + '\n' +
            filteredData.map((r: any) => {
                const sla = r.date && r.date_publish_do && r.date_publish_do !== '-'
                    ? dayjs(r.date_publish_do).diff(dayjs(r.date), 'day')
                    : '';
                const row: any = { ...r, inbound_paperwork_sla_day: sla, item_type: r.item_type || 'Barang Jual' };
                return headers.map(h => `"${row[h] ?? ''}"`).join(',');
            }).join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `inbound_arrival_${dayjs().format('YYYY-MM-DD')}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        message.success('Export berhasil');
    };

    // CSV Import — reads by header name, not column position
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
                    date: normalizeDate(get('date', dayjs().format('YYYY-MM-DD'))),
                    scheduled_arrival_time: normalizeDateTime(get('scheduled_arrival_time', '')),
                    arrival_time: normalizeDateTime(get('arrival_time', dayjs().format('YYYY-MM-DD HH:mm:ss'))),
                    finish_unloading_time: normalizeDateTime(get('finish_unloading_time', '')),
                    brand: get('brand'),
                    item_type: get('item_type'),
                    receipt_no: get('receipt_no'),
                    po_no: get('po_no'),
                    supplier: get('supplier'),
                    plan_qty: parseInt(get('plan_qty', '0')) || 0,
                    po_qty: parseInt(get('po_qty', '0')) || 0,
                    receive_qty: parseInt(get('receive_qty', '0')) || 0,
                    putaway_qty: parseInt(get('putaway_qty', '0')) || 0,
                    pending_qty: parseInt(get('pending_qty', '0')) || 0,
                    kingdee_status: get('kingdee_status'),
                    date_publish_do: normalizeDate(get('date_publish_do', '')),
                    remarks_publish_do: get('remarks_publish_do'),
                    urgensi: get('urgensi'),
                    operator: get('operator'),
                    note: get('note'),
                    status: get('status', 'Completed'),
                };
            }).filter(obj => Object.values(obj).some(v => v !== '' && v !== 0 && v != null && v !== 'Completed'));
            if (rows.length === 0) { message.warning('Tidak ada data valid'); return; }
            try {
                // Build lookup of existing arrivals by receipt_no+date for upsert
                // (same receipt_no on different dates = different records)
                const existingByKey: Record<string, any> = {};
                data.forEach((d: any) => {
                    const rn = (d.receipt_no || '').trim().toLowerCase();
                    const dt = (d.date || '').trim();
                    const key = `${rn}||${dt}`;
                    if (rn) existingByKey[key] = d;
                });

                const toUpdate: { id: number; payload: any }[] = [];
                const toCreate: any[] = [];

                rows.forEach((row: any) => {
                    const rn = (row.receipt_no || '').trim().toLowerCase();
                    const dt = (row.date || '').trim();
                    const key = `${rn}||${dt}`;
                    const existing = rn ? existingByKey[key] : null;
                    if (existing) {
                        toUpdate.push({ id: existing.id, payload: row });
                    } else {
                        toCreate.push(row);
                    }
                });

                let processed = 0;
                const total = toUpdate.length + toCreate.length;
                const msgKey = 'arrivals-import';
                message.open({ key: msgKey, type: 'loading', content: `Importing... 0/${total}`, duration: 0 });

                // Update existing records one by one
                for (const item of toUpdate) {
                    await arrivalsApi.update(item.id, item.payload);
                    processed++;
                    if (processed % 50 === 0) {
                        message.open({ key: msgKey, type: 'loading', content: `Importing... ${processed}/${total} (updating)`, duration: 0 });
                    }
                }

                // Create new records in batches
                if (toCreate.length > 0) {
                    const CHUNK = 1000;
                    for (let i = 0; i < toCreate.length; i += CHUNK) {
                        await arrivalsApi.batchImport(toCreate.slice(i, i + CHUNK));
                        processed += Math.min(CHUNK, toCreate.length - i);
                        message.open({ key: msgKey, type: 'loading', content: `Importing... ${processed}/${total} (creating)`, duration: 0 });
                    }
                }

                message.destroy(msgKey);
                message.success(`✅ ${toUpdate.length} updated, ${toCreate.length} created`);
                fetchAll(true);
            } catch {
                message.error('Import gagal');
            }
        };
        reader.readAsText(file);
        return false;
    };

    const { filteredRows: tableFilteredData, onTableChange, hasColumnFilters } =
        useFilteredTableData(filteredData, columns);
    const hasActiveFilters = Boolean(dateRange || searchTerms.length || hasColumnFilters);
    const handleDeleteFiltered = async () => {
        await bulkDeleteIds(arrivalsApi.bulkDelete, tableFilteredData.map(row => row.id));
        setSelectedKeys([]);
        fetchAll(true);
    };

    return (
        <div>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <h2 style={{ margin: 0, color: '#fff' }}>Inbound Arrival</h2>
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
                    <Popover
                        trigger="click"
                        placement="bottomRight"
                        content={
                            <div style={{ width: 280 }}>
                                <div style={{ marginBottom: 8, fontSize: 12, color: 'rgba(255,255,255,0.45)' }}>
                                    Masukkan keyword (satu per baris)
                                </div>
                                <Input.TextArea
                                    value={search}
                                    onChange={e => setSearch(e.target.value)}
                                    placeholder={"Keyword 1\nKeyword 2\nKeyword 3"}
                                    autoSize={{ minRows: 4, maxRows: 10 }}
                                    style={{ marginBottom: 8 }}
                                />
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)' }}>
                                        {searchTerms.length > 0 ? `${searchTerms.length} keyword aktif` : 'Tidak ada filter'}
                                    </span>
                                    {search && (
                                        <Button size="small" danger onClick={() => setSearch('')}>Clear</Button>
                                    )}
                                </div>
                            </div>
                        }
                    >
                        <Badge count={searchTerms.length} size="small" offset={[-4, 4]}>
                            <Button icon={<SearchOutlined />}>
                                {searchTerms.length > 0 ? `Search (${searchTerms.length})` : 'Search'}
                            </Button>
                        </Badge>
                    </Popover>
                    <Button icon={<ReloadOutlined />} onClick={() => fetchAll()}>Refresh</Button>
                    <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>Tambah</Button>
                    <Upload accept=".csv" showUploadList={false} beforeUpload={handleImport as any}>
                        <Button icon={<UploadOutlined />}>Import</Button>
                    </Upload>
                    <Button icon={<DownloadOutlined />} onClick={() => downloadCsvTemplate(
                        ['date', 'scheduled_arrival_time', 'arrival_time', 'finish_unloading_time', 'brand', 'item_type', 'receipt_no', 'po_no', 'supplier', 'plan_qty', 'po_qty', 'kingdee_status', 'date_publish_do', 'remarks_publish_do', 'urgensi', 'operator', 'note'],
                        'Arrivals_template'
                    )}>Template</Button>
                    <Button icon={<DownloadOutlined />} onClick={handleExport}>Export</Button>
                    <DeleteFilteredButton
                        title="Inbound Arrival"
                        count={tableFilteredData.length}
                        active={isSupervisor && hasActiveFilters}
                        onDelete={handleDeleteFiltered}
                    />
                    {isSupervisor && data.length > 0 && (
                        <Button danger icon={<ClearOutlined />} onClick={handleClearAll}>Clear All</Button>
                    )}
                </Space>
            </div>

            {/* Bulk delete */}
            {isSupervisor && selectedKeys.length > 0 && (
                <Popconfirm title={`Hapus ${selectedKeys.length} data?`} onConfirm={handleBulkDelete}>
                    <Button danger style={{ marginBottom: 12 }}><DeleteOutlined /> Hapus {selectedKeys.length} data</Button>
                </Popconfirm>
            )}

            <Table
                dataSource={tableFilteredData}
                columns={columns}
                rowKey="id"
                loading={loading}
                size="small"
                scroll={{ x: 1400, y: 'calc(100vh - 280px)' }}
                pagination={{ defaultPageSize: 20, showSizeChanger: true, showTotal: (t) => `Total ${t} data` }}
                rowSelection={isSupervisor ? { selectedRowKeys: selectedKeys, onChange: setSelectedKeys } : undefined}
                onChange={onTableChange}
            />

            {/* Add / Edit Modal */}
            <Modal
                title={editId ? 'Edit Arrival' : 'Tambah Arrival'}
                open={modalOpen}
                onCancel={() => setModalOpen(false)}
                onOk={handleSave}
                width={520}
            >
                <Form form={form} layout="vertical">
                    <Form.Item name="date" label="Tanggal Kedatangan" rules={[{ required: true }]}
                        tooltip="Pilih tanggal kedatangan">
                        <DatePicker
                            format="YYYY-MM-DD"
                            placeholder="Pilih tanggal kedatangan"
                            style={{ width: '100%' }}
                        />
                    </Form.Item>
                    <Form.Item name="scheduled_arrival_time" label="Jadwal Kedatangan"
                        tooltip="Jadwal/rencana waktu kedatangan">
                        <DatePicker
                            showTime
                            format="YYYY-MM-DD HH:mm:ss"
                            placeholder="Pilih jadwal kedatangan"
                            style={{ width: '100%' }}
                        />
                    </Form.Item>
                    <Form.Item name="arrival_time" label="Waktu Kedatangan"
                        tooltip="Waktu aktual kedatangan">
                        <DatePicker
                            showTime
                            format="YYYY-MM-DD HH:mm:ss"
                            placeholder="Pilih waktu kedatangan"
                            style={{ width: '100%' }}
                        />
                    </Form.Item>
                    <Form.Item name="finish_unloading_time" label="Selesai Unloading"
                        tooltip="Waktu selesai unloading">
                        <DatePicker
                            showTime
                            format="YYYY-MM-DD HH:mm:ss"
                            placeholder="Pilih waktu selesai unloading"
                            style={{ width: '100%' }}
                        />
                    </Form.Item>
                    <Form.Item name="brand" label="Brand" rules={[{ required: true }]}>
                        <Input />
                    </Form.Item>
                    {editId ? (
                        // Edit mode: single receipt/po/qty fields
                        <>
                            <Form.Item name="receipt_no" label="Receipt No" rules={[{ required: true }]}>
                                <Input />
                            </Form.Item>
                            <Form.Item name="po_no" label="PO No" rules={[{ required: true }]}>
                                <Input />
                            </Form.Item>
                            <Form.Item name="supplier" label="Supplier">
                                <Input />
                            </Form.Item>
                            <Form.Item name="plan_qty" label="Plan Qty">
                                <InputNumber style={{ width: '100%' }} min={0} />
                            </Form.Item>
                            <Form.Item name="po_qty" label="PO Qty" rules={[{ required: true }]}>
                                <InputNumber style={{ width: '100%' }} min={0} />
                            </Form.Item>
                        </>
                    ) : (
                        // Add mode: dynamic list of receipt/po/qty entries
                        <>
                            <Form.Item name="supplier" label="Supplier">
                                <Input />
                            </Form.Item>
                            <Form.Item name="plan_qty" label="Plan Qty">
                                <InputNumber style={{ width: '100%' }} min={0} />
                            </Form.Item>
                            <div style={{
                                border: '1px solid rgba(255,255,255,0.15)',
                                borderRadius: 8,
                                padding: '16px 12px 8px',
                                marginBottom: 16,
                                background: 'rgba(255,255,255,0.03)',
                            }}>
                                <div style={{ marginBottom: 12, fontWeight: 600, color: 'rgba(255,255,255,0.85)' }}>
                                    Receipt / PO Entries
                                </div>
                                <Form.List name="entries" initialValue={[{ receipt_no: '', po_no: '', po_qty: 0 }]}>
                                    {(fields, { add, remove }) => (
                                        <>
                                            {fields.map(({ key, name, ...restField }, index) => (
                                                <div key={key} style={{
                                                    display: 'flex',
                                                    gap: 8,
                                                    alignItems: 'flex-start',
                                                    marginBottom: 8,
                                                    paddingBottom: index < fields.length - 1 ? 8 : 0,
                                                    borderBottom: index < fields.length - 1 ? '1px dashed rgba(255,255,255,0.1)' : 'none',
                                                }}>
                                                    <div style={{ flex: 1 }}>
                                                        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)', marginBottom: 4 }}>#{index + 1}</div>
                                                        <Form.Item
                                                            {...restField}
                                                            name={[name, 'receipt_no']}
                                                            rules={[{ required: true, message: 'Receipt No wajib diisi' }]}
                                                            style={{ marginBottom: 6 }}
                                                        >
                                                            <Input placeholder="Receipt No" size="small" />
                                                        </Form.Item>
                                                        <Form.Item
                                                            {...restField}
                                                            name={[name, 'po_no']}
                                                            rules={[{ required: true, message: 'PO No wajib diisi' }]}
                                                            style={{ marginBottom: 6 }}
                                                        >
                                                            <Input placeholder="PO No" size="small" />
                                                        </Form.Item>
                                                        <Form.Item
                                                            {...restField}
                                                            name={[name, 'po_qty']}
                                                            rules={[{ required: true, message: 'PO Qty wajib diisi' }]}
                                                            style={{ marginBottom: 0 }}
                                                        >
                                                            <InputNumber placeholder="PO Qty" size="small" min={0} style={{ width: '100%' }} />
                                                        </Form.Item>
                                                    </div>
                                                    {fields.length > 1 && (
                                                        <Button
                                                            type="text"
                                                            danger
                                                            icon={<MinusCircleOutlined />}
                                                            onClick={() => remove(name)}
                                                            style={{ marginTop: 20 }}
                                                        />
                                                    )}
                                                </div>
                                            ))}
                                            <Button
                                                type="dashed"
                                                onClick={() => add({ receipt_no: '', po_no: '', po_qty: 0 })}
                                                block
                                                icon={<PlusOutlined />}
                                                style={{ marginTop: 4 }}
                                            >
                                                Tambah Receipt / PO
                                            </Button>
                                        </>
                                    )}
                                </Form.List>
                            </div>
                        </>
                    )}
                    <Form.Item name="operator" label="Operator">
                        <Select
                            showSearch
                            allowClear
                            placeholder="Pilih operator"
                            options={employees
                                .filter(e => e.is_active !== 'Inactive')
                                .map(e => ({ label: e.name, value: e.name }))
                            }
                        />
                    </Form.Item>
                    <Form.Item name="note" label="Note">
                        <Input.TextArea rows={2} />
                    </Form.Item>
                    <Form.Item name="item_type" label="Item Type" initialValue="Barang Jual">
                        <Select options={[
                            { label: 'ATK', value: 'ATK' },
                            { label: 'Barang Jual', value: 'Barang Jual' },
                            { label: 'Gimmick', value: 'Gimmick' },
                        ]} />
                    </Form.Item>
                    <Form.Item name="kingdee_status" label="Kingdee Status">
                        <Select allowClear placeholder="Pilih status" options={[
                            { label: 'Done', value: 'Done' },
                            { label: 'Pending', value: 'Pending' },
                        ]} />
                    </Form.Item>
                    <Form.Item name="date_publish_do" label="Date of Publish DO" tooltip="Tanggal publish DO">
                        <DatePicker format="YYYY-MM-DD" placeholder="Pilih tanggal" style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item name="remarks_publish_do" label="Remarks of Date Publish DO">
                        <Input.TextArea rows={2} />
                    </Form.Item>
                    <Form.Item name="urgensi" label="Urgensi">
                        <Select allowClear placeholder="Pilih urgensi" options={[
                            { label: 'YA', value: 'YA' },
                            { label: 'TIDAK', value: 'TIDAK' },
                        ]} />
                    </Form.Item>
                </Form>
            </Modal>
        </div>
    );
}
