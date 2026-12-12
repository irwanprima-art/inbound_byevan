import { useState, useEffect, useCallback, useMemo } from 'react';
import { downloadCsvTemplate, normalizeDate } from '../utils/csvTemplate';
import {
    Table, Button, Space, Input, Modal, Form, Upload, message, Popconfirm,
    Typography, Tooltip, DatePicker,
} from 'antd';
import {
    PlusOutlined, UploadOutlined, DownloadOutlined, DeleteOutlined,
    EditOutlined, ReloadOutlined, SearchOutlined, ClearOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { FilterValue } from 'antd/es/table/interface';
import { isAxiosError } from 'axios';
import { Resizable } from 'react-resizable';
import 'react-resizable/css/styles.css';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { usePageActive } from '../contexts/ActivePageContext';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';

const { Title } = Typography;

// Resizable header cell for drag-to-resize columns
const ResizableTitle = (props: any) => {
    const { onResize, width, ...restProps } = props;
    if (!width) return <th {...restProps} />;
    return (
        <Resizable
            width={width}
            height={0}
            handle={
                <span
                    className="react-resizable-handle"
                    style={{ position: 'absolute', right: -5, bottom: 0, top: 0, width: 10, cursor: 'col-resize', zIndex: 1 }}
                    onClick={e => e.stopPropagation()}
                />
            }
            onResize={onResize}
            draggableOpts={{ enableUserSelectHack: false }}
        >
            <th {...restProps} />
        </Resizable>
    );
};

interface DataPageProps<T> {
    title: string;
    api: {
        list: (params?: any) => Promise<{ data: any }>;
        create: (data: Record<string, unknown>) => Promise<any>;
        update: (id: number, data: Record<string, unknown>) => Promise<any>;
        remove: (id: number) => Promise<any>;
        bulkDelete: (ids: number[]) => Promise<any>;
        bulkDeleteFiltered: (params: Record<string, string>) => Promise<any>;
        sync: (data: Record<string, unknown>[]) => Promise<any>;
        batchImport: (data: Record<string, unknown>[]) => Promise<any>;
    };
    columns: ColumnsType<T>;
    formFields: React.ReactNode;
    csvHeaders?: string[];
    parseCSVRow?: (row: string[], headers?: string[]) => Record<string, unknown>;
    /** Map CSV header names to database field names, e.g. { 'Phy Inventory#': 'phy_inv' } */
    columnMap?: Record<string, string>;
    /** Fields that should be parsed as numbers */
    numberFields?: string[];
    /** Compute additional searchable text from a row (for computed columns like Remarks) */
    computeSearchText?: (item: T) => string;
    /** Field name containing the date value, e.g. 'date'. When set, a date range picker is shown. */
    dateField?: string;
    /** Extra filter UI nodes rendered before the search bar */
    extraFilterUi?: React.ReactNode;
    /** Server-side query parameters for extra filters shown in extraFilterUi */
    filteredDeleteParams?: Record<string, string | string[] | undefined>;
    /** String columns that use a contains-style header filter */
    columnSearchFields?: string[];
    /** Extra filter function applied per row (after date+search filters) */
    extraFilterFn?: (item: T) => boolean;
    /** Extra buttons rendered after the Export CSV button in the toolbar */
    extraButtons?: React.ReactNode | ((selectedKeys: React.Key[], selectedRows: T[]) => React.ReactNode);
    /** Async callback to enrich/transform data after fetching (e.g. join from another API) */
    enrichData?: (items: T[]) => Promise<T[]>;
    /** Override headers used for Export CSV (when different from import csvHeaders) */
    exportHeaders?: string[];
    /** Transform each row before export (to add computed fields). Return a new object with extra keys. */
    exportRowMapper?: (item: T) => Record<string, any>;
    /** When true, hide the Edit button in actions column (for non-supervisor restriction) */
    hideEdit?: boolean;
}

export default function DataPage<T extends { id: number }>({
    title, api, columns, formFields, csvHeaders, parseCSVRow, columnMap, numberFields, /* computeSearchText removed */ dateField, extraFilterUi, filteredDeleteParams, columnSearchFields, extraFilterFn, extraButtons, enrichData, exportHeaders, exportRowMapper, hideEdit,
}: DataPageProps<T>) {
    const { user } = useAuth();
    const pageActive = usePageActive();
    const [searchParams] = useSearchParams();
    const [data, setData] = useState<T[]>([]);
    const [loading, setLoading] = useState(false);
    const [search, setSearch] = useState(searchParams.get('search') || '');
    const [modalOpen, setModalOpen] = useState(false);
    const [editRecord, setEditRecord] = useState<T | null>(null);
    const [selectedKeys, setSelectedKeys] = useState<React.Key[]>([]);
    const [tableFilters, setTableFilters] = useState<Record<string, FilterValue | null>>({});
    const [dateRange, setDateRange] = useState<[Dayjs, Dayjs] | null>(null);
    const [form] = Form.useForm();
    const [debouncedSearch, setDebouncedSearch] = useState(search);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(50);
    const [total, setTotal] = useState(0);

    useEffect(() => {
        const handler = setTimeout(() => {
            setDebouncedSearch(search);
        }, 500);
        return () => clearTimeout(handler);
    }, [search]);

    useEffect(() => {
        setPage(1);
    }, [debouncedSearch, dateRange]);

    const canDelete = user?.role === 'supervisor' || user?.role === 'leader';
    const isSupervisor = user?.role === 'supervisor';

    const fetchData = useCallback(async (silent = false) => {
        if (!silent) setLoading(true);
        try {
            const params: Record<string, any> = {
                page,
                pageSize,
                search: debouncedSearch || undefined,
            };
            if (dateField && dateRange) {
                params.dateField = dateField;
                params.startDate = dateRange[0].format('YYYY-MM-DD');
                params.endDate = dateRange[1].format('YYYY-MM-DD');
            }
            Object.entries(tableFilters).forEach(([field, values]) => {
                if (values?.length) {
                    const queryField = columnSearchFields?.includes(field) ? `filter_${field}` : field;
                    params[queryField] = values.join(',');
                }
            });

            const res = await api.list(params);
            
            let items = [];
            let totalCount = 0;
            
            if (res.data && typeof res.data === 'object' && !Array.isArray(res.data) && 'total' in res.data) {
                items = res.data.data || [];
                totalCount = res.data.total || 0;
            } else {
                items = Array.isArray(res.data) ? res.data : (res.data?.data || []);
                totalCount = items.length;
                items.sort((a: any, b: any) => b.id - a.id);
            }

            if (enrichData) items = await enrichData(items);
            setData(items);
            setTotal(totalCount);
        } catch (err) {
            if (!silent) message.error('Gagal memuat data');
        } finally {
            if (!silent) setLoading(false);
        }
    }, [api, enrichData, page, pageSize, debouncedSearch, dateRange, dateField, tableFilters]);

    useEffect(() => { fetchData(); }, [fetchData]);

    // Auto-refresh every 60 seconds (silent — no loading spinner)
    useEffect(() => {
        if (!pageActive) return;
        const interval = setInterval(() => { fetchData(true); }, 60000);
        return () => clearInterval(interval);
    }, [fetchData, pageActive]);

    const handleAdd = () => {
        setEditRecord(null);
        form.resetFields();
        setModalOpen(true);
    };

    const handleEdit = (record: T) => {
        setEditRecord(record);
        setModalOpen(true);
    };

    // Populate form after modal opens
    useEffect(() => {
        if (modalOpen) {
            if (editRecord) {
                form.setFieldsValue(editRecord as any);
            } else {
                form.resetFields();
            }
        }
    }, [modalOpen, editRecord, form]);

    const handleSave = async () => {
        try {
            const values = await form.validateFields();
            if (editRecord) {
                await api.update(editRecord.id, values);
                message.success('Data berhasil diupdate');
            } else {
                await api.create(values);
                message.success('Data berhasil ditambahkan');
            }
            setModalOpen(false);
            fetchData(true);
        } catch (err: any) {
            if (err.response) message.error('Gagal menyimpan: ' + (err.response?.data?.error || ''));
        }
    };

    const handleDelete = async (id: number) => {
        try {
            await api.remove(id);
            message.success('Data berhasil dihapus');
            fetchData(true);
        } catch {
            message.error('Gagal menghapus');
        }
    };

    const handleBulkDelete = async () => {
        try {
            await api.bulkDelete(selectedKeys as number[]);
            message.success(`${selectedKeys.length} data berhasil dihapus`);
            setSelectedKeys([]);
            fetchData(true);
        } catch {
            message.error('Gagal menghapus');
        }
    };

    const deleteFilterParams = useMemo(() => {
        const params: Record<string, string> = {};
        const activeSearch = debouncedSearch.trim();
        if (activeSearch) params.search = activeSearch;
        if (dateField && dateRange) {
            params.dateField = dateField;
            params.startDate = dateRange[0].format('YYYY-MM-DD');
            params.endDate = dateRange[1].format('YYYY-MM-DD');
        }
        Object.entries(tableFilters).forEach(([field, values]) => {
            if (values?.length) {
                const queryField = columnSearchFields?.includes(field) ? `filter_${field}` : field;
                params[queryField] = values.map(String).join(',');
            }
        });
        Object.entries(filteredDeleteParams || {}).forEach(([field, value]) => {
            if (value?.length) params[field] = Array.isArray(value) ? value.join(',') : value;
        });
        return params;
    }, [debouncedSearch, dateField, dateRange, tableFilters, filteredDeleteParams, columnSearchFields]);

    const hasActiveDeleteFilters = Object.keys(deleteFilterParams).length > 0;

    const handleDeleteFiltered = () => {
        Modal.confirm({
            title: `⚠️ Hapus ${total} Data Terfilter`,
            content: `Hapus semua ${total} data ${title} yang sesuai dengan filter aktif? Tindakan ini tidak bisa dibatalkan.`,
            okText: `Ya, Hapus ${total} Data`,
            okType: 'danger',
            cancelText: 'Batal',
            onOk: async () => {
                try {
                    const result = await api.bulkDeleteFiltered(deleteFilterParams);
                    const deleted = Number(result.data?.deleted || 0);
                    message.success(`${deleted} data ${title} berhasil dihapus`);
                    setSelectedKeys([]);
                    setTableFilters({});
                    fetchData(true);
                } catch (error) {
                    const serverMessage = isAxiosError<{ error?: string }>(error)
                        ? error.response?.data?.error
                        : undefined;
                    message.error(serverMessage || 'Gagal menghapus data terfilter');
                }
            },
        });
    };

    const handleClearAll = () => {
        Modal.confirm({
            title: '⚠️ Clear All Data',
            content: `Apakah Anda yakin ingin menghapus SEMUA ${data.length} data ${title}? Tindakan ini tidak bisa dibatalkan!`,
            okText: 'Ya, Hapus Semua',
            okType: 'danger',
            cancelText: 'Batal',
            onOk: async () => {
                try {
                    await api.sync([]);
                    message.success(`Semua data ${title} berhasil dihapus`);
                    setSelectedKeys([]);
                    fetchData(true);
                } catch {
                    message.error('Gagal menghapus semua data');
                }
            },
        });
    };

    // Helper: parse a CSV line respecting quotes
    const parseCsvLine = (line: string): string[] => {
        const cells: string[] = [];
        let current = '';
        let inQuotes = false;
        for (const ch of line) {
            if (ch === '"') { inQuotes = !inQuotes; continue; }
            if (ch === ',' && !inQuotes) { cells.push(current.trim()); current = ''; continue; }
            current += ch;
        }
        cells.push(current.trim());
        return cells;
    };

    // Helper: normalize a CSV header to a field name
    const normalizeHeader = (h: string): string => {
        return h.toLowerCase()
            .replace(/[#.%]/g, '')
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_|_$/g, '');
    };

    const handleImport = (file: File) => {
        const reader = new FileReader();
        reader.onload = async (e) => {
            const text = e.target?.result as string;
            const lines = text.split('\n').filter(l => l.trim());
            if (lines.length < 2) {
                message.warning('File CSV kosong');
                return;
            }

            const headerCells = parseCsvLine(lines[0]);
            const rows = lines.slice(1).map(l => parseCsvLine(l));

            // Build field mappings from header
            const fieldMap: { index: number; field: string }[] = [];
            headerCells.forEach((h, i) => {
                const normalized = normalizeHeader(h);
                const mappedField = columnMap?.[h] || columnMap?.[normalized] || normalized;
                if (mappedField && mappedField !== 'id') {
                    fieldMap.push({ index: i, field: mappedField });
                }
            });

            const numSet = new Set(numberFields || []);

            // Parse each row using the detected field mapping
            let parsed: Record<string, unknown>[];
            if (parseCSVRow) {
                parsed = rows.map(r => parseCSVRow(r, headerCells)).filter(obj => obj && Object.values(obj).some(v => v !== '' && v !== 0 && v != null));
            } else {
                parsed = rows.map(cells => {
                    const obj: Record<string, unknown> = {};
                    fieldMap.forEach(({ index, field }) => {
                        const val = cells[index] ?? '';
                        if (numSet.has(field)) {
                            obj[field] = parseInt(val) || 0;
                        } else if (field.includes('date') || field === 'date') {
                            obj[field] = normalizeDate(val);
                        } else {
                            obj[field] = val;
                        }
                    });
                    return obj;
                }).filter(obj => Object.values(obj).some(v => v !== '' && v !== 0));
            }

            if (parsed.length === 0) {
                message.warning('Tidak ada data valid dalam CSV');
                return;
            }

            // Send in chunks of 1000 rows
            const CHUNK_SIZE = 1000;
            const totalChunks = Math.ceil(parsed.length / CHUNK_SIZE);
            let imported = 0;
            const msgKey = 'datapage-import';
            message.open({ key: msgKey, type: 'loading', content: `Importing... 0/${parsed.length}`, duration: 0 });

            try {
                for (let i = 0; i < totalChunks; i++) {
                    const chunk = parsed.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
                    await api.batchImport(chunk);
                    imported += chunk.length;
                    message.open({ key: msgKey, type: 'loading', content: `Importing... ${imported}/${parsed.length}`, duration: 0 });
                }
                message.destroy(msgKey);
                message.success(`✅ ${imported} data berhasil diimport`);
                fetchData(true);
            } catch {
                message.destroy(msgKey);
                message.error(`Gagal import (${imported}/${parsed.length} berhasil)`);
                if (imported > 0) fetchData(true);
            }
        };
        reader.readAsText(file);
        return false;
    };

    // Filter data by extra filters (memoized so typing in search / resizing columns
    // doesn't re-run the full per-row filter on every render)
    const filtered = useMemo(() => {
        if (!extraFilterFn) return data;
        return data.filter(item => extraFilterFn(item));
    }, [data, extraFilterFn]);

    const handleExport = async () => {
        const headers = exportHeaders || csvHeaders;
        if (!headers) return;

        const msgKey = 'exporting';
        message.loading({ content: 'Menyiapkan export...', key: msgKey, duration: 0 });
        
        try {
            const params: Record<string, any> = {
                page: 1,
                pageSize: 999999, // fetch all for export
                search: debouncedSearch || undefined,
            };
            if (dateField && dateRange) {
                params.dateField = dateField;
                params.startDate = dateRange[0].format('YYYY-MM-DD');
                params.endDate = dateRange[1].format('YYYY-MM-DD');
            }

            const res = await api.list(params);
            let itemsToExport = [];
            
            if (res.data && typeof res.data === 'object' && !Array.isArray(res.data) && 'total' in res.data) {
                itemsToExport = res.data.data || [];
            } else {
                itemsToExport = Array.isArray(res.data) ? res.data : (res.data?.data || []);
            }
            if (enrichData) itemsToExport = await enrichData(itemsToExport);

            const finalExportData = itemsToExport.filter((item: any) => {
                if (extraFilterFn) return extraFilterFn(item);
                return true;
            });

            const headerLine = headers.join(',');
            const rows = finalExportData.map((item: any) => {
                const mapped = exportRowMapper ? { ...item, ...exportRowMapper(item) } : item;
                return headers.map(h => {
                    const key = h.replace(/\s+/g, '_').toLowerCase();
                    const val = mapped[key] ?? '';
                    const s = String(val);
                    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
                }).join(',');
            });
            const csv = '\uFEFF' + [headerLine, ...rows].join('\n');
            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${title.toLowerCase().replace(/\s+/g, '_')}_export.csv`;
            a.click();
            URL.revokeObjectURL(url);
            message.success({ content: 'Export berhasil', key: msgKey });
        } catch (err) {
            message.error({ content: 'Gagal export data', key: msgKey });
        }
    };

    // Column widths state for resizable columns
    const [colWidths, setColWidths] = useState<Record<string, number>>({});

    // Initialize column widths from props
    useEffect(() => {
        const widths: Record<string, number> = {};
        columns.forEach((col: any) => {
            const key = col.key || col.dataIndex;
            if (key && col.width) widths[key] = col.width;
            else if (key) widths[key] = 150;
        });
        setColWidths(prev => ({ ...widths, ...prev }));
    }, [columns]);

    const handleResize = (key: string) => (_: any, { size }: any) => {
        setColWidths(prev => ({ ...prev, [key]: size.width }));
    };

    // Add action column + apply resizable widths
    const fullColumns: ColumnsType<T> = [
        ...columns.map((col: any) => {
            const key = col.key || col.dataIndex;
            return {
                ...col,
                width: colWidths[key] || col.width || 150,
                ...(col.filters ? { filteredValue: tableFilters[String(key)] || null } : {}),
                onHeaderCell: (column: any) => ({
                    width: column.width,
                    onResize: handleResize(key),
                }),
            };
        }),
        {
            title: 'Updated By',
            key: 'updated_by',
            dataIndex: 'updated_by',
            width: 120,
            render: (v: string) => v
                ? <span style={{ color: 'rgba(255,255,255,0.45)', fontSize: 12, fontStyle: 'italic' }}>{v}</span>
                : <span style={{ color: 'rgba(255,255,255,0.2)', fontSize: 11 }}>—</span>,
        },
        {
            title: 'Actions',
            key: 'actions',
            width: 100,
            fixed: 'right',
            render: (_, record: T) => (
                <Space size="small">
                    {!hideEdit && (
                        <Tooltip title="Edit">
                            <Button type="text" icon={<EditOutlined />} onClick={() => handleEdit(record)} />
                        </Tooltip>
                    )}
                    {canDelete && (
                        <Popconfirm title="Hapus data ini?" onConfirm={() => handleDelete(record.id)}>
                            <Tooltip title="Hapus">
                                <Button type="text" danger icon={<DeleteOutlined />} />
                            </Tooltip>
                        </Popconfirm>
                    )}
                </Space>
            ),
        },
    ];

    const tableComponents = { header: { cell: ResizableTitle } };


    return (
        <div>
            <div style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                marginBottom: 16,
            }}>
                <Title level={4} style={{ margin: 0, color: '#fff' }}>{title}</Title>
                <Space wrap>
                    {extraFilterUi && <>{extraFilterUi}</>}
                    {dateField && (
                        <>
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
                        </>
                    )}
                    <Input
                        placeholder="Search..."
                        prefix={<SearchOutlined />}
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        style={{ width: 240 }}
                        allowClear
                    />
                    <Button icon={<ReloadOutlined />} onClick={() => fetchData()}>Refresh</Button>
                    {!hideEdit && <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>Tambah</Button>}
                    {!hideEdit && csvHeaders && (parseCSVRow || columnMap) && (
                        <Upload accept=".csv" showUploadList={false} beforeUpload={handleImport}>
                            <Button icon={<UploadOutlined />}>Import</Button>
                        </Upload>
                    )}
                    {csvHeaders && (
                        <>
                            <Button icon={<DownloadOutlined />} onClick={() => downloadCsvTemplate(csvHeaders, `${title.replace(/\s+/g, '_')}_template`)}>Template</Button>
                            <Button icon={<DownloadOutlined />} onClick={handleExport}>Export</Button>
                        </>
                    )}
                    {typeof extraButtons === 'function' ? extraButtons(selectedKeys, data.filter(d => selectedKeys.includes(d.id as any))) : extraButtons}
                    {canDelete && selectedKeys.length > 0 && (
                        <Popconfirm title={`Hapus ${selectedKeys.length} data?`} onConfirm={handleBulkDelete}>
                            <Button danger icon={<DeleteOutlined />}>
                                Hapus ({selectedKeys.length})
                            </Button>
                        </Popconfirm>
                    )}
                    {canDelete && hasActiveDeleteFilters && total > 0 && (
                        <Button danger icon={<DeleteOutlined />} onClick={handleDeleteFiltered}>
                            Hapus Terfilter ({total})
                        </Button>
                    )}
                    {isSupervisor && data.length > 0 && (
                        <Button danger icon={<ClearOutlined />} onClick={handleClearAll}>
                            Clear All
                        </Button>
                    )}
                </Space>
            </div>

            <Table
                rowKey="id"
                columns={fullColumns}
                dataSource={filtered}
                loading={loading}
                scroll={{ x: 'max-content', y: 'calc(100vh - 280px)' }}
                pagination={{
                    current: page,
                    pageSize: pageSize,
                    total: total,
                    showSizeChanger: true,
                    showTotal: (t) => `Total: ${t}`,
                }}
                onChange={(pagination, filters) => {
                    setTableFilters(filters);
                    setPage(pagination.current || 1);
                    setPageSize(pagination.pageSize || 50);
                }}
                rowSelection={canDelete ? {
                    selectedRowKeys: selectedKeys,
                    onChange: setSelectedKeys,
                } : undefined}
                size="small"
                components={tableComponents}
            />

            <Modal
                title={editRecord ? `Edit ${title}` : `Tambah ${title}`}
                open={modalOpen}
                onCancel={() => setModalOpen(false)}
                onOk={handleSave}
                width={640}
            >
                <Form form={form} layout="vertical">
                    {formFields}
                </Form>
            </Modal>
        </div>
    );
}
