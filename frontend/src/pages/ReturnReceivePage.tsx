import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Table, Button, Input, Space, Modal, Form, InputNumber, Tag, message, Popconfirm, Upload, DatePicker, Popover, Badge } from 'antd';
import {
    PlusOutlined, DeleteOutlined, EditOutlined, SearchOutlined,
    DownloadOutlined, UploadOutlined, ReloadOutlined, ClearOutlined,
} from '@ant-design/icons';
import { useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import { useAuth } from '../contexts/AuthContext';
import { usePageActive } from '../contexts/ActivePageContext';
import { returnReceivesApi, returnTransactionsApi } from '../api/client';
import { normalizeDate, downloadCsvTemplate } from '../utils/csvTemplate';
import DeleteFilteredButton from '../components/DeleteFilteredButton';
import useFilteredTableData from '../hooks/useFilteredTableData';
import { bulkDeleteIds } from '../utils/bulkDeleteIds';

export default function ReturnReceivePage() {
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
    const [form] = Form.useForm();
    const editRecord = useRef<any>(null);

    /* ── Fetch ── */
    const fetchAll = useCallback(async (silent = false) => {
        if (!silent) setLoading(true);
        try {
            const [rRes, tRes] = await Promise.all([returnReceivesApi.list(), returnTransactionsApi.list()]);
            const receives = rRes.data || [];
            receives.sort((a: any, b: any) => b.id - a.id);
            setData(receives);
            setTransData(tRes.data || []);
        } catch {
            if (!silent) message.error('Gagal memuat data');
        } finally {
            if (!silent) setLoading(false);
        }
    }, []);

    useEffect(() => { fetchAll(); }, [fetchAll]);
    useEffect(() => {
        if (!pageActive) return;
        const iv = setInterval(() => { fetchAll(true); }, 60000);
        return () => clearInterval(iv);
    }, [fetchAll, pageActive]);

    /* ── Enrich: First Receive & Last Putaway from Return Transaction ── */
    const txLookup = useMemo(() => {
        const map: Record<string, { firstReceive: string | null; lastPutaway: string | null }> = {};
        transData.forEach((tx: any) => {
            const key = (tx.receipt_no || '').trim().toLowerCase();
            if (!key) return;
            if (!map[key]) map[key] = { firstReceive: null, lastPutaway: null };
            const type = (tx.operate_type || '').trim().toLowerCase();
            const txTime = tx.time_transaction || '';
            if (type === 'receive' || type === 'receiving') {
                if (txTime && (!map[key].firstReceive || txTime < map[key].firstReceive!)) {
                    map[key].firstReceive = txTime;
                }
            } else if (type === 'putaway') {
                if (txTime && (!map[key].lastPutaway || txTime > map[key].lastPutaway!)) {
                    map[key].lastPutaway = txTime;
                }
            }
        });
        return map;
    }, [transData]);

    const enrichedData = useMemo(() => data.map((row: any) => {
        const key = (row.receipt_no || '').trim().toLowerCase();
        const tx = txLookup[key] || { firstReceive: null, lastPutaway: null };
        return { ...row, first_receive: tx.firstReceive || '-', last_putaway: tx.lastPutaway || '-' };
    }), [data, txLookup]);

    /* ── Filter ── */
    const searchTerms = useMemo(() =>
        search.split('\n').map(t => t.trim().toLowerCase()).filter(Boolean),
    [search]);

    const filteredData = useMemo(() => {
        let result = enrichedData;
        if (dateRange) {
            result = result.filter((d: any) => {
                const dd = dayjs(d.return_date || d.receive_date);
                if (!dd.isValid()) return true;
                return !dd.isBefore(dateRange[0], 'day') && !dd.isAfter(dateRange[1], 'day');
            });
        }
        if (searchTerms.length === 0) return result;
        return result.filter((d: any) => searchTerms.some(q => Object.values(d).some(v => String(v).toLowerCase().includes(q))));
    }, [enrichedData, dateRange, searchTerms]);

    /* ── Columns ── */
    const columns = [
        { title: 'Return Date', dataIndex: 'return_date', key: 'return_date', width: 110, sorter: (a: any, b: any) => (a.return_date || '').localeCompare(b.return_date || '') },
        { title: 'Receive Date', dataIndex: 'receive_date', key: 'receive_date', width: 110 },
        { title: 'Brand', dataIndex: 'brand', key: 'brand', width: 100 },
        { title: 'Receipt No', dataIndex: 'receipt_no', key: 'receipt_no', width: 140 },
        { title: 'Ref#', dataIndex: 'ref_no', key: 'ref_no', width: 130 },
        { title: 'Owner', dataIndex: 'owner', key: 'owner', width: 100 },
        { title: 'Arrival Date', dataIndex: 'arrival_date', key: 'arrival_date', width: 110 },
        { title: 'Tracking#', dataIndex: 'tracking_no', key: 'tracking_no', width: 140 },
        { title: 'SKU', dataIndex: 'sku', key: 'sku', width: 140 },
        {
            title: 'Stock Status', dataIndex: 'stock_status', key: 'stock_status', width: 110,
            render: (v: string) => {
                if (!v) return '-';
                const color = v.toLowerCase().includes('good') ? 'green' : v.toLowerCase().includes('damage') ? 'red' : 'default';
                return <Tag color={color}>{v}</Tag>;
            },
        },
        { title: 'Return Qty', dataIndex: 'return_qty', key: 'return_qty', width: 90, sorter: (a: any, b: any) => a.return_qty - b.return_qty },
        { title: 'Operator', dataIndex: 'operator', key: 'operator', width: 110 },
        { title: 'Return Reason', dataIndex: 'return_reason', key: 'return_reason', width: 150 },
        { title: 'Reason Group', dataIndex: 'reason_group', key: 'reason_group', width: 120 },
        { title: 'First Receive', dataIndex: 'first_receive', key: 'first_receive', width: 160, render: (v: string) => <span style={{ color: v === '-' ? 'rgba(255,255,255,0.3)' : '#60a5fa' }}>{v}</span> },
        { title: 'Last Putaway', dataIndex: 'last_putaway', key: 'last_putaway', width: 160, render: (v: string) => <span style={{ color: v === '-' ? 'rgba(255,255,255,0.3)' : '#a78bfa' }}>{v}</span> },
        {
            title: 'Aksi', key: 'action', width: 100, fixed: 'right' as const,
            render: (_: any, r: any) => (
                <Space size="small">
                    <Button type="link" icon={<EditOutlined />} onClick={() => handleEdit(r)} />
                    {isSupervisor && (
                        <Popconfirm title="Hapus?" onConfirm={() => handleDelete(r.id)}>
                            <Button type="link" danger icon={<DeleteOutlined />} />
                        </Popconfirm>
                    )}
                </Space>
            ),
        },
    ];

    /* ── CRUD ── */
    const handleAdd = () => { editRecord.current = null; setEditId(null); form.resetFields(); setModalOpen(true); };
    const handleEdit = (record: any) => { editRecord.current = record; setEditId(record.id); setModalOpen(true); };

    useEffect(() => {
        if (modalOpen) {
            if (editRecord.current) {
                const rec = { ...editRecord.current };
                rec.return_date = rec.return_date && rec.return_date !== '-' ? (dayjs(rec.return_date).isValid() ? dayjs(rec.return_date) : null) : null;
                rec.receive_date = rec.receive_date && rec.receive_date !== '-' ? (dayjs(rec.receive_date).isValid() ? dayjs(rec.receive_date) : null) : null;
                rec.arrival_date = rec.arrival_date && rec.arrival_date !== '-' ? (dayjs(rec.arrival_date).isValid() ? dayjs(rec.arrival_date) : null) : null;
                form.setFieldsValue(rec);
            } else {
                form.resetFields();
            }
        }
    }, [modalOpen, form]);

    const handleSave = async () => {
        try {
            const vals = await form.validateFields();
            const toDateStr = (v: any, fmt: string) => v && typeof v === 'object' && v.format ? v.format(fmt) : (v || '');
            vals.return_date = toDateStr(vals.return_date, 'YYYY-MM-DD');
            vals.receive_date = toDateStr(vals.receive_date, 'YYYY-MM-DD');
            vals.arrival_date = toDateStr(vals.arrival_date, 'YYYY-MM-DD');
            if (editId) { await returnReceivesApi.update(editId, vals); message.success('Data diupdate'); }
            else { await returnReceivesApi.create(vals); message.success('Data ditambahkan'); }
            setModalOpen(false);
            fetchAll(true);
        } catch (err: any) {
            if (err.response) message.error('Error: ' + (err.response?.data?.error || 'Unknown'));
        }
    };

    const handleDelete = async (id: number) => { await returnReceivesApi.remove(id); message.success('Data dihapus'); fetchAll(true); };
    const handleBulkDelete = async () => { await returnReceivesApi.bulkDelete(selectedKeys as number[]); message.success(`${selectedKeys.length} data dihapus`); setSelectedKeys([]); fetchAll(true); };
    const handleClearAll = () => {
        Modal.confirm({
            title: '⚠️ Clear All Data',
            content: `Apakah Anda yakin ingin menghapus SEMUA ${data.length} data Return Receive? Tindakan ini tidak bisa dibatalkan!`,
            okText: 'Ya, Hapus Semua', okType: 'danger', cancelText: 'Batal',
            onOk: async () => {
                try { await returnReceivesApi.sync([]); message.success('Semua data berhasil dihapus'); setSelectedKeys([]); fetchAll(true); }
                catch { message.error('Gagal menghapus semua data'); }
            },
        });
    };

    /* ── CSV Export (all columns including auto-calculated) ── */
    const handleExport = () => {
        const headers = ['return_date', 'receive_date', 'brand', 'receipt_no', 'ref_no', 'owner', 'arrival_date', 'tracking_no', 'sku', 'stock_status', 'return_qty', 'operator', 'return_reason', 'reason_group', 'first_receive', 'last_putaway'];
        const csv = '\uFEFF' + headers.join(',') + '\n' +
            filteredData.map((r: any) => headers.map(h => `"${r[h] ?? ''}"`).join(',')).join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = `Return_Receive_${dayjs().format('YYYY-MM-DD')}.csv`; a.click();
        URL.revokeObjectURL(url);
    };

    /* ── CSV Import (header-based matching) ── */
    const handleImport = (file: File) => {
        const reader = new FileReader();
        reader.onload = async (e) => {
            const text = e.target?.result as string;
            const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim());
            if (lines.length < 2) { message.warning('CSV kosong'); return; }
            const rawHeaders = lines[0].replace(/^\uFEFF/, '').split(',').map(h => h.trim().replace(/^"|"$/g, ''));

            // Normalize header: "Return Date" → "return_date", "Ref#" → "ref_no", "Tracking#" → "tracking_no"
            const headers = rawHeaders.map(h =>
                h.toLowerCase()
                    .replace(/[#]/g, '')
                    .replace(/[^a-z0-9]+/g, '_')
                    .replace(/^_|_$/g, '')
            );

            // Exact match lookup
            const colIdx = (name: string): number => {
                // Try exact match first
                let idx = headers.indexOf(name);
                if (idx >= 0) return idx;
                // Try alias mapping
                const aliases: Record<string, string[]> = {
                    ref_no: ['ref', 'ref_no', 'reference'],
                    tracking_no: ['tracking', 'tracking_no', 'tracking_number'],
                    return_qty: ['return_qty', 'qty', 'quantity'],
                    stock_status: ['stock_status', 'status'],
                    return_reason: ['return_reason', 'reason'],
                    reason_group: ['reason_group', 'group'],
                };
                const aliasList = aliases[name];
                if (aliasList) {
                    for (const alias of aliasList) {
                        idx = headers.indexOf(alias);
                        if (idx >= 0) return idx;
                    }
                }
                return -1;
            };

            const parseCSVLine = (line: string): string[] => {
                const cells: string[] = [];
                let current = '';
                let inQuotes = false;
                for (let i = 0; i < line.length; i++) {
                    const ch = line[i];
                    if (inQuotes) {
                        if (ch === '"') {
                            if (i + 1 < line.length && line[i + 1] === '"') { current += '"'; i++; }
                            else { inQuotes = false; }
                        } else { current += ch; }
                    } else {
                        if (ch === '"') { inQuotes = true; }
                        else if (ch === ',') { cells.push(current.trim()); current = ''; }
                        else { current += ch; }
                    }
                }
                cells.push(current.trim());
                return cells;
            };

            const rows = lines.slice(1).map(line => {
                const cells = parseCSVLine(line);
                const get = (name: string, fallback = '') => { const i = colIdx(name); return i >= 0 && cells[i] ? cells[i] : fallback; };
                return {
                    return_date: normalizeDate(get('return_date')),
                    receive_date: normalizeDate(get('receive_date')),
                    brand: get('brand'),
                    receipt_no: get('receipt_no'),
                    ref_no: get('ref_no'),
                    owner: get('owner'),
                    arrival_date: normalizeDate(get('arrival_date')),
                    tracking_no: get('tracking_no'),
                    sku: get('sku'),
                    stock_status: get('stock_status'),
                    return_qty: parseInt(get('return_qty', '0')) || 0,
                    operator: get('operator'),
                    return_reason: get('return_reason'),
                    reason_group: get('reason_group'),
                };
            }).filter(obj => Object.values(obj).some(v => v !== '' && v !== 0 && v != null));

            if (rows.length === 0) { message.warning('Tidak ada data valid'); return; }
            try {
                const CHUNK = 1000;
                const msgKey = 'return-receive-import';
                message.open({ key: msgKey, type: 'loading', content: `Importing... 0/${rows.length}`, duration: 0 });
                let processed = 0;
                for (let i = 0; i < rows.length; i += CHUNK) {
                    await returnReceivesApi.batchImport(rows.slice(i, i + CHUNK));
                    processed += Math.min(CHUNK, rows.length - i);
                    message.open({ key: msgKey, type: 'loading', content: `Importing... ${processed}/${rows.length}`, duration: 0 });
                }
                message.destroy(msgKey);
                message.success(`✅ ${rows.length} data berhasil diimport`);
                fetchAll(true);
            } catch { message.error('Import gagal'); }
        };
        reader.readAsText(file);
        return false;
    };

    // Template: only manual fields (no auto-calculated)
    const { filteredRows: tableFilteredData, onTableChange, hasColumnFilters } =
        useFilteredTableData(filteredData, columns);
    const hasActiveFilters = Boolean(dateRange || searchTerms.length || hasColumnFilters);
    const handleDeleteFiltered = async () => {
        await bulkDeleteIds(returnReceivesApi.bulkDelete, tableFilteredData.map(row => row.id));
        setSelectedKeys([]);
        fetchAll(true);
    };

    const templateHeaders = ['return_date', 'receive_date', 'brand', 'receipt_no', 'ref_no', 'owner', 'arrival_date', 'tracking_no', 'sku', 'stock_status', 'return_qty', 'operator', 'return_reason', 'reason_group'];

    return (
        <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <h2 style={{ margin: 0, color: '#fff' }}>Return Receive</h2>
                <Space wrap>
                    <DatePicker.RangePicker value={dateRange} onChange={(dates) => setDateRange(dates as [Dayjs, Dayjs] | null)} format="DD/MM/YYYY" placeholder={['Dari Tanggal', 'Sampai Tanggal']} allowClear style={{ background: 'rgba(255,255,255,0.05)', borderColor: 'rgba(255,255,255,0.15)' }} />
                    <Button size="small" onClick={() => { const now = dayjs(); setDateRange([now.startOf('month'), now.endOf('month')]); }}>Bulan Ini</Button>
                    <Button size="small" onClick={() => { const prev = dayjs().subtract(1, 'month'); setDateRange([prev.startOf('month'), prev.endOf('month')]); }}>Bulan Lalu</Button>
                    {dateRange && <Button size="small" danger onClick={() => setDateRange(null)}>Reset</Button>}
                    <Popover trigger="click" placement="bottomRight" content={<div style={{ width: 280 }}><div style={{ marginBottom: 8, fontSize: 12, color: 'rgba(255,255,255,0.45)' }}>Masukkan keyword (satu per baris)</div><Input.TextArea value={search} onChange={e => setSearch(e.target.value)} placeholder={"Keyword 1\nKeyword 2\nKeyword 3"} autoSize={{ minRows: 4, maxRows: 10 }} style={{ marginBottom: 8 }} /><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><span style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)' }}>{searchTerms.length > 0 ? `${searchTerms.length} keyword aktif` : 'Tidak ada filter'}</span>{search && <Button size="small" danger onClick={() => setSearch('')}>Clear</Button>}</div></div>}><Badge count={searchTerms.length} size="small" offset={[-4, 4]}><Button icon={<SearchOutlined />}>{searchTerms.length > 0 ? `Search (${searchTerms.length})` : 'Search'}</Button></Badge></Popover>
                    <Button icon={<ReloadOutlined />} onClick={() => fetchAll()}>Refresh</Button>
                    <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>Tambah</Button>
                    <Upload accept=".csv" showUploadList={false} beforeUpload={handleImport as any}>
                        <Button icon={<UploadOutlined />}>Import</Button>
                    </Upload>
                    <Button icon={<DownloadOutlined />} onClick={() => downloadCsvTemplate(templateHeaders, 'Return_Receive_template')}>Template</Button>
                    <Button icon={<DownloadOutlined />} onClick={handleExport}>Export</Button>
                    <DeleteFilteredButton
                        title="Return Receive"
                        count={tableFilteredData.length}
                        active={isSupervisor && hasActiveFilters}
                        onDelete={handleDeleteFiltered}
                    />
                    {isSupervisor && data.length > 0 && <Button danger icon={<ClearOutlined />} onClick={handleClearAll}>Clear All</Button>}
                </Space>
            </div>

            {isSupervisor && selectedKeys.length > 0 && (
                <Popconfirm title={`Hapus ${selectedKeys.length} data?`} onConfirm={handleBulkDelete}>
                    <Button danger style={{ marginBottom: 12 }}><DeleteOutlined /> Hapus {selectedKeys.length} data</Button>
                </Popconfirm>
            )}

            <Table dataSource={tableFilteredData} columns={columns} rowKey="id" loading={loading} size="small" scroll={{ x: 'max-content' }}
                pagination={{ defaultPageSize: 100, showSizeChanger: true, pageSizeOptions: ['50', '100', '200', '500'], showTotal: (t) => `Total ${t} data` }}
                rowSelection={isSupervisor ? { selectedRowKeys: selectedKeys, onChange: (keys) => setSelectedKeys(keys) } : undefined}
                onChange={onTableChange}
            />

            <Modal title={editId ? 'Edit Return Receive' : 'Tambah Return Receive'} open={modalOpen} onCancel={() => setModalOpen(false)} onOk={handleSave} width={600}>
                <Form form={form} layout="vertical">
                    <Form.Item name="return_date" label="Return Date"><DatePicker format="YYYY-MM-DD" placeholder="Pilih tanggal return" style={{ width: '100%' }} /></Form.Item>
                    <Form.Item name="receive_date" label="Receive Date"><DatePicker format="YYYY-MM-DD" placeholder="Pilih tanggal receive" style={{ width: '100%' }} /></Form.Item>
                    <Form.Item name="brand" label="Brand"><Input /></Form.Item>
                    <Form.Item name="receipt_no" label="Receipt No" rules={[{ required: true }]}><Input /></Form.Item>
                    <Form.Item name="ref_no" label="Ref#"><Input /></Form.Item>
                    <Form.Item name="owner" label="Owner"><Input /></Form.Item>
                    <Form.Item name="arrival_date" label="Arrival Date"><DatePicker format="YYYY-MM-DD" placeholder="Pilih tanggal arrival" style={{ width: '100%' }} /></Form.Item>
                    <Form.Item name="tracking_no" label="Tracking#"><Input /></Form.Item>
                    <Form.Item name="sku" label="SKU"><Input /></Form.Item>
                    <Form.Item name="stock_status" label="Stock Status"><Input /></Form.Item>
                    <Form.Item name="return_qty" label="Return Qty"><InputNumber style={{ width: '100%' }} min={0} /></Form.Item>
                    <Form.Item name="operator" label="Operator"><Input /></Form.Item>
                    <Form.Item name="return_reason" label="Return Reason"><Input /></Form.Item>
                    <Form.Item name="reason_group" label="Reason Group"><Input /></Form.Item>
                </Form>
            </Modal>
        </div>
    );
}
