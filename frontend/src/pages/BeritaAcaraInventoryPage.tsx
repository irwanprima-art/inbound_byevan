import { useState, useEffect, useCallback, useRef } from 'react';
import { LOGO_BASE64 } from '../assets/logoBase64';
import {
    Button, Input, Select, DatePicker, Form, Table, Typography, Space, message,
    Card, Tabs, Popconfirm, Modal, Divider, Statistic, Row, Col, Popover, Badge,
} from 'antd';
import {
    PrinterOutlined, PlusOutlined, DeleteOutlined, ReloadOutlined,
    FileTextOutlined, SearchOutlined, EyeOutlined, DownloadOutlined,
    CameraOutlined,
} from '@ant-design/icons';
import { beritaAcaraApi, stockOpnamesApi } from '../api/client';
import dayjs from 'dayjs';

const { Title, Text } = Typography;
const { TextArea } = Input;

const INVENTORY_DOC_TYPES = [
    { label: 'Stock Opname', value: 'Stock Opname' },
    { label: 'Disposal', value: 'Disposal' },
    { label: 'Adjustment', value: 'Adjustment' },
    { label: 'Transfer Barang Damage', value: 'Transfer Barang Damage' },
];

const INVENTORY_TYPE_SET = new Set(INVENTORY_DOC_TYPES.map(d => d.value));

interface SkuItem {
    do_number?: string;
    sku: string;
    description: string;
    location: string;
    sys_qty: number;
    phy_qty: number;
    variance: number;
    note: string;
}

interface TransferDamageItem {
    do_number?: string;
    sku: string;
    description: string;
    batch_number: string;
    mfg_date: string;
    exp_date: string;
    damage_reason: string;
    qty?: number;
}

interface DisposalItem {
    do_number?: string;
    sku: string;
    description: string;
    batch_number: string;
    mfg_date: string;
    exp_date: string;
    qty: number;
}

interface SOSummary {
    totalSku: number;
    totalSysQty: number;
    totalPhyQty: number;
    totalVariance: number;
    accuracy: number;
    matched: number;
    unmatched: number;
}

function generateDocNumber(existingDocs: any[], docType: string): string {
    const now = dayjs();
    const prefix = `INV-${now.format('MMYY')}`;
    const year = now.format('YYYY');
    let maxSeq = 0;
    existingDocs
        .filter(d => d.doc_type === docType)
        .forEach(d => {
            const dn = d.doc_number || '';
            const match = dn.match(/INV-\d{4}-(\d{4})/);
            if (match) {
                const seq = parseInt(match[1]) || 0;
                if (seq > maxSeq) maxSeq = seq;
            }
        });
    const nextSeq = (maxSeq + 1).toString().padStart(4, '0');
    return `${prefix}-${nextSeq}/WH-JC/${year}`;
}

function calcSummary(items: SkuItem[]): SOSummary {
    let totalSysQty = 0, totalPhyQty = 0, totalVariance = 0, matched = 0, unmatched = 0;
    const skuSet = new Set<string>();
    items.forEach(item => {
        skuSet.add(item.sku);
        totalSysQty += item.sys_qty || 0;
        totalPhyQty += item.phy_qty || 0;
        totalVariance += item.variance || 0;
        if ((item.variance || 0) === 0) matched++; else unmatched++;
    });
    const accuracy = totalSysQty > 0 ? (totalPhyQty / totalSysQty) * 100 : 100;
    return { totalSku: skuSet.size, totalSysQty, totalPhyQty, totalVariance, accuracy, matched, unmatched };
}

function normalizePhotos(photos: string | string[] | undefined): string[] {
    if (Array.isArray(photos)) return photos.filter(Boolean);
    return photos ? [photos] : [];
}

async function appendPhotoFiles(
    files: FileList | null,
    setPhotos: React.Dispatch<React.SetStateAction<string[]>>,
) {
    if (!files?.length) return;

    const selectedFiles = Array.from(files);
    const validFiles = selectedFiles.filter(file => file.size <= 5 * 1024 * 1024);
    if (validFiles.length !== selectedFiles.length) message.error('Setiap foto harus berukuran maksimal 5MB');
    if (validFiles.length === 0) return;

    try {
        const photos = await Promise.all(validFiles.map(file => new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => typeof reader.result === 'string'
                ? resolve(reader.result)
                : reject(new Error('Gagal membaca file foto'));
            reader.onerror = () => reject(reader.error || new Error('Gagal membaca file foto'));
            reader.readAsDataURL(file);
        })));
        setPhotos(previous => [...previous, ...photos]);
        message.success(`${photos.length} foto berhasil ditambahkan`);
    } catch (error) {
        message.error(error instanceof Error ? error.message : 'Gagal membaca file foto');
    }
}

export default function BeritaAcaraInventoryPage() {
    const [docs, setDocs] = useState<any[]>([]);
    const [loading, setLoading] = useState(false);
    const [activeTab, setActiveTab] = useState('create');
    const [search, setSearch] = useState('');

    const [form] = Form.useForm();
    const [items, setItems] = useState<SkuItem[]>([]);
    const [skuInput, setSkuInput] = useState('');
    const skuRef = useRef<any>(null);
    const docType = Form.useWatch('doc_type', form);

    const [transferItems, setTransferItems] = useState<TransferDamageItem[]>([]);
    const isTransferDamage = docType === 'Transfer Barang Damage';
    const formDate = Form.useWatch('date', form);

    // Photos for Transfer Barang Damage
    const [photoFisik, setPhotoFisik] = useState<string>('');
    const [photoWms, setPhotoWms] = useState<string>('');

    // Disposal items and photos
    const [disposalItems, setDisposalItems] = useState<DisposalItem[]>([]);
    const isDisposal = docType === 'Disposal';
    const [disposalPhotoFisik, setDisposalPhotoFisik] = useState<string[]>([]);
    const [disposalPhotoWms, setDisposalPhotoWms] = useState<string[]>([]);


    const [soLoading, setSoLoading] = useState(false);
    const [soItems, setSoItems] = useState<SkuItem[]>([]);

    const [previewDoc, setPreviewDoc] = useState<any>(null);
    const [previewOpen, setPreviewOpen] = useState(false);

    const isStockOpname = docType === 'Stock Opname';
    const isManualEntry = !isStockOpname && !isTransferDamage && !isDisposal;

    const fetchData = useCallback(async () => {
        setLoading(true);
        try {
            const res = await beritaAcaraApi.list();
            const data = (res.data || []).filter((d: any) => INVENTORY_TYPE_SET.has(d.doc_type));
            data.sort((a: any, b: any) => b.id - a.id);
            setDocs(data);
        } catch { message.error('Gagal memuat data'); }
        setLoading(false);
    }, []);

    useEffect(() => { fetchData(); }, [fetchData]);

    // Auto-fetch stock opname data when Stock Opname type + date selected
    useEffect(() => {
        if (!isStockOpname || !formDate) {
            setSoItems([]);
            return;
        }
        const dateStr = dayjs(formDate).format('YYYY-MM-DD');
        let cancelled = false;

        (async () => {
            setSoLoading(true);
            try {
                const res = await stockOpnamesApi.list();
                const all = res.data || [];
                const filtered = all.filter((r: any) => r.date === dateStr);
                if (!cancelled) {
                    setSoItems(filtered.map((r: any) => ({
                        do_number: '',
                        sku: r.sku || '',
                        description: r.description || '',
                        location: r.location || '',
                        sys_qty: r.sys_qty || 0,
                        phy_qty: r.phy_qty || 0,
                        variance: r.variance || 0,
                        note: '',
                    })));
                }
            } catch {
                if (!cancelled) message.error('Gagal memuat data Stock Opname');
            }
            if (!cancelled) setSoLoading(false);
        })();
        return () => { cancelled = true; };
    }, [isStockOpname, formDate]);

    // For non-stock-opname types: manual SKU entry
    const handleAddSku = () => {
        const sku = skuInput.trim();
        if (!sku) return;
        if (isTransferDamage) {
            if (transferItems.find(i => i.sku.toLowerCase() === sku.toLowerCase())) {
                message.warning('SKU sudah ada di daftar');
            } else {
                setTransferItems([...transferItems, { do_number: '', sku, description: '', batch_number: '', mfg_date: '', exp_date: '', damage_reason: '', qty: 0 }]);
            }
        } else {
            if (items.find(i => i.sku.toLowerCase() === sku.toLowerCase())) {
                message.warning('SKU sudah ada di daftar');
            } else {
                setItems([...items, { do_number: '', sku, description: '', location: '', sys_qty: 0, phy_qty: 0, variance: 0, note: '' }]);
            }
        }
        setSkuInput('');
        setTimeout(() => skuRef.current?.focus(), 50);
    };

    const handleRemoveSku = (index: number) => setItems(items.filter((_, i) => i !== index));
    const handleRemoveTransferItem = (index: number) => setTransferItems(transferItems.filter((_, i) => i !== index));

    const handleItemChange = (index: number, field: string, value: any) => {
        setItems(items.map((item, i) => {
            if (i !== index) return item;
            const updated = { ...item, [field]: value };
            if (field === 'sys_qty' || field === 'phy_qty') {
                updated.variance = (updated.phy_qty || 0) - (updated.sys_qty || 0);
            }
            return updated;
        }));
    };

    const handleTransferItemChange = (index: number, field: string, value: any) => {
        setTransferItems(transferItems.map((item, i) => i !== index ? item : { ...item, [field]: value }));
    };

    const handleDisposalItemChange = (index: number, field: string, value: any) => {
        setDisposalItems(disposalItems.map((item, i) => i !== index ? item : { ...item, [field]: value }));
    };
    const handleRemoveDisposalItem = (index: number) => setDisposalItems(disposalItems.filter((_, i) => i !== index));

    const handleSaveAndPrint = async () => {
        let vals: any;
        try { vals = await form.validateFields(); } catch { message.error('Lengkapi semua field!'); return; }

        const finalItems = isDisposal ? disposalItems : (isTransferDamage ? transferItems : (isStockOpname ? soItems : items));
        if (finalItems.length === 0) { message.warning(isStockOpname ? 'Tidak ada data stock opname di tanggal ini!' : 'Tambahkan minimal 1 SKU!'); return; }

        const docNumber = generateDocNumber(docs, vals.doc_type);
        const summary = isStockOpname ? calcSummary(finalItems as SkuItem[]) : null;

        // For Transfer Damage, store photos + security name in notes as JSON
        let notesVal = isStockOpname ? JSON.stringify(summary) : (vals.notes || '');
        if (isTransferDamage) {
            notesVal = JSON.stringify({ security_name: vals.security_name || '', photo_fisik: photoFisik, photo_wms: photoWms });
        }
        if (isDisposal) {
            notesVal = JSON.stringify({ photo_fisik: disposalPhotoFisik, photo_wms: disposalPhotoWms });
        }

        const payload = {
            doc_type: vals.doc_type,
            doc_number: docNumber,
            date: dayjs(vals.date).format('YYYY-MM-DD'),
            checker: vals.checker,
            kepada: vals.kepada ? `${vals.kepada}:::${vals.kepada_posisi || ''}` : '',
            dari: 'PT. Global Jet Ecommerce',
            items: JSON.stringify(finalItems),
            notes: notesVal,
        };

        try {
            await beritaAcaraApi.create(payload);
            message.success('Berita Acara tersimpan!');
            setPreviewDoc({
                ...payload, items: finalItems, summary,
                kepadaName: vals.kepada || '', kepadaPosisi: vals.kepada_posisi || '',
                securityName: vals.security_name || '',
                photoFisik: isDisposal ? disposalPhotoFisik : photoFisik,
                photoWms: isDisposal ? disposalPhotoWms : photoWms,
            });
            setPreviewOpen(true);
            form.resetFields();
            form.setFieldsValue({ dari: 'PT. Global Jet Ecommerce', date: dayjs() });
            setItems([]);
            setSoItems([]);
            setTransferItems([]);
            setDisposalItems([]);
            setDisposalPhotoFisik([]);
            setDisposalPhotoWms([]);
            setPhotoFisik('');
            setPhotoWms('');
            fetchData();
        } catch (err: any) {
            message.error(err?.response?.data?.error || 'Gagal menyimpan');
        }
    };


    const handlePrint = async () => {
        const el = document.getElementById('ba-inventory-print');
        if (!el) return;
        const html = el.innerHTML;

        // Build header and footer HTML that will repeat on every page
        const headerHtml = document.getElementById('ba-print-header')?.innerHTML || '';
        const footerHtml = document.getElementById('ba-print-footer')?.innerHTML || '';

        const win = window.open('', '_blank');
        if (!win) return;
        win.document.write(`<!DOCTYPE html><html><head><title>Berita Acara Inventory</title>
<style>
    @page { size: A4 portrait; margin: 18mm 16mm 22mm 16mm; }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body { height: 100%; margin: 0; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #1a1a1a; font-size: 12px; }

    /* Repeating header/footer via table layout */
    .page-table { width: 100%; border-collapse: collapse; }
    .page-table td { padding: 0; border: none; vertical-align: top; }
    .page-header { padding-bottom: 8px; }
    .page-footer { padding-top: 8px; }
    .page-header, .page-footer { border: none; }

    .doc-header { display: flex; align-items: center; justify-content: space-between; padding-bottom: 10px; border-bottom: 2px solid #e0e0e0; }
    .doc-header img { height: 48px; }
    .print-footer-inner { border-top: 1.5px solid #d0d0d0; padding-top: 8px; text-align: left; font-size: 8px; color: #888; line-height: 1.5; }

    .content-area table { width: 100%; border-collapse: collapse; margin: 12px 0; }
    .content-area th, .content-area td { border: 1px solid #333; padding: 5px 8px; text-align: left; font-size: 10px; }
    .content-area th { background: #eee; font-weight: 700; text-transform: uppercase; font-size: 9px; }

    .summary-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 14px 0; }
    .summary-box { border: 1px solid #ccc; border-radius: 6px; padding: 8px; text-align: center; }
    .summary-box .label { font-size: 9px; color: #777; text-transform: uppercase; letter-spacing: 0.5px; }
    .summary-box .value { font-size: 16px; font-weight: 700; color: #1a1a1a; margin-top: 2px; }

    .page-break { page-break-before: always; }

    /* Hide the duplicate header/footer source in preview */
    #ba-print-header, #ba-print-footer { display: none; }
    /* Hide inline preview-only header in print output */
    .content-area > .preview-only { display: none; }
</style></head><body>

<table class="page-table">
    <thead><tr><td class="page-header">${headerHtml}</td></tr></thead>
    <tfoot><tr><td class="page-footer">${footerHtml}</td></tr></tfoot>
    <tbody><tr><td class="content-area">${html}</td></tr></tbody>
</table>

</body></html>`);
        win.document.close();
        const imgs = win.document.querySelectorAll('img');
        await Promise.all(Array.from(imgs).map(img => img.complete ? Promise.resolve() : new Promise(r => { img.onload = r; img.onerror = r; })));
        setTimeout(() => win.print(), 200);
    };

    const handleView = (record: any) => {
        let parsedItems: SkuItem[] = [];
        try { parsedItems = JSON.parse(record.items || '[]'); } catch { parsedItems = []; }
        let summary: SOSummary | null = null;
        if (record.doc_type === 'Stock Opname') {
            try { summary = JSON.parse(record.notes || '{}'); } catch { summary = calcSummary(parsedItems); }
            if (!summary || !summary.totalSku) summary = calcSummary(parsedItems);
        }
        let kepadaName = record.kepada || '';
        let kepadaPosisi = '';
        if (kepadaName.includes(':::')) {
            const parts = kepadaName.split(':::');
            kepadaName = parts[0];
            kepadaPosisi = parts[1] || '';
        }
        // Parse Transfer Damage metadata from notes
        let securityName = '';
        let viewPhotoFisik: string | string[] = '';
        let viewPhotoWms: string | string[] = '';
        if (record.doc_type === 'Transfer Barang Damage' || record.doc_type === 'Disposal') {
            try {
                const meta = JSON.parse(record.notes || '{}');
                securityName = meta.security_name || '';
                viewPhotoFisik = record.doc_type === 'Disposal'
                    ? normalizePhotos(meta.photo_fisik)
                    : meta.photo_fisik || '';
                viewPhotoWms = record.doc_type === 'Disposal'
                    ? normalizePhotos(meta.photo_wms)
                    : meta.photo_wms || '';
            } catch { /* old format, ignore */ }
        }
        setPreviewDoc({ ...record, items: parsedItems, summary, kepadaName, kepadaPosisi, securityName, photoFisik: viewPhotoFisik, photoWms: viewPhotoWms });
        setPreviewOpen(true);
    };

    const handleDelete = async (id: number) => {
        try { await beritaAcaraApi.remove(id); message.success('Dihapus'); fetchData(); } catch { message.error('Gagal menghapus'); }
    };

    const columns = [
        { title: 'No. Dokumen', dataIndex: 'doc_number', key: 'doc_number', width: 220, render: (v: string) => <Text style={{ color: '#60a5fa', fontWeight: 600 }}>{v}</Text> },
        { title: 'Jenis', dataIndex: 'doc_type', key: 'doc_type', width: 200, render: (v: string) => { const c = v === 'Stock Opname' ? '#10b981' : v === 'Disposal' ? '#f87171' : v === 'Transfer Barang Damage' ? '#38bdf8' : '#fbbf24'; return <span style={{ color: c, fontWeight: 600 }}>{v}</span>; } },
        { title: 'Tanggal', dataIndex: 'date', key: 'date', width: 110 },
        { title: 'PIC', dataIndex: 'checker', key: 'checker', width: 150 },
        { title: 'Items', dataIndex: 'items', key: 'items', width: 80, render: (v: string) => { try { return JSON.parse(v || '[]').length; } catch { return 0; } } },
        { title: 'Aksi', key: 'actions', width: 100, fixed: 'right' as const, render: (_: any, r: any) => (<Space> <Button type="text" size="small" icon={<EyeOutlined />} onClick={() => handleView(r)} /> <Popconfirm title="Hapus?" onConfirm={() => handleDelete(r.id)}><Button type="text" size="small" icon={<DeleteOutlined />} danger /></Popconfirm> </Space>) },
    ];

    const searchTerms = search.split('\n').map(t => t.trim().toLowerCase()).filter(Boolean);

    const filteredDocs = docs.filter(d => {
        if (searchTerms.length === 0) return true;
        return searchTerms.some(q =>
            (d.doc_number || '').toLowerCase().includes(q) || (d.doc_type || '').toLowerCase().includes(q) || (d.checker || '').toLowerCase().includes(q)
        );
    });

    const soSummary = soItems.length > 0 ? calcSummary(soItems) : null;

    return (
        <div style={{ padding: '0 4px' }}>
            <Title level={4} style={{ margin: '0 0 16px', color: '#fff' }}>📋 Berita Acara Inventory</Title>

            <Tabs activeKey={activeTab} onChange={setActiveTab} items={[
                {
                    key: 'create', label: <span><FileTextOutlined /> Buat Baru</span>,
                    children: (
                        <Card style={{ background: '#0d1117', border: '1px solid rgba(255,255,255,0.08)' }}>
                            <Form form={form} layout="vertical" initialValues={{ dari: 'PT. Global Jet Ecommerce', date: dayjs() }}>
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
                                    <Form.Item name="doc_type" label="Jenis Berita Acara" rules={[{ required: true, message: 'Pilih jenis' }]}>
                                        <Select options={INVENTORY_DOC_TYPES} placeholder="Pilih jenis" />
                                    </Form.Item>
                                    <Form.Item name="date" label="Tanggal" rules={[{ required: true }]}>
                                        <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
                                    </Form.Item>
                                    <Form.Item name="checker" label="PIC" rules={[{ required: true, message: 'Isi nama PIC' }]}>
                                        <Input placeholder="Nama PIC" />
                                    </Form.Item>
                                    <Form.Item name="kepada" label="Kepada (Nama)">
                                        <Input placeholder="Nama Tujuan" />
                                    </Form.Item>
                                    <Form.Item name="kepada_posisi" label="Jabatan/Posisi Kepada">
                                        <Input placeholder="Contoh: Manager" />
                                    </Form.Item>
                                    <Form.Item name="dari" label="Dari">
                                        <Input disabled />
                                    </Form.Item>
                                </div>

                                {/* Stock Opname: auto-loaded data + summary */}
                                {isStockOpname && (
                                    <>
                                        <Divider style={{ borderColor: 'rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.6)' }}>
                                            📊 Summary Stock Opname — {formDate ? dayjs(formDate).format('DD/MM/YYYY') : '(pilih tanggal)'}
                                        </Divider>

                                        {soLoading ? (
                                            <div style={{ textAlign: 'center', padding: 24, color: 'rgba(255,255,255,0.4)' }}>Memuat data stock opname...</div>
                                        ) : soItems.length === 0 ? (
                                            <div style={{ textAlign: 'center', padding: 24, color: 'rgba(255,255,255,0.3)' }}>
                                                {formDate ? 'Tidak ada data stock opname di tanggal ini' : 'Pilih tanggal untuk memuat data'}
                                            </div>
                                        ) : soSummary && (
                                            <>
                                                <Row gutter={16} style={{ marginBottom: 16 }}>
                                                    <Col span={4}><Card size="small" style={{ background: 'rgba(99,102,241,0.1)', border: 'none', textAlign: 'center' }}><Statistic title={<span style={{ color: 'rgba(255,255,255,0.5)', fontSize: 11 }}>Total SKU</span>} value={soSummary.totalSku} valueStyle={{ color: '#60a5fa', fontSize: 20 }} /></Card></Col>
                                                    <Col span={4}><Card size="small" style={{ background: 'rgba(99,102,241,0.1)', border: 'none', textAlign: 'center' }}><Statistic title={<span style={{ color: 'rgba(255,255,255,0.5)', fontSize: 11 }}>Total Sys Qty</span>} value={soSummary.totalSysQty} valueStyle={{ color: '#fff', fontSize: 20 }} /></Card></Col>
                                                    <Col span={4}><Card size="small" style={{ background: 'rgba(99,102,241,0.1)', border: 'none', textAlign: 'center' }}><Statistic title={<span style={{ color: 'rgba(255,255,255,0.5)', fontSize: 11 }}>Total Phy Qty</span>} value={soSummary.totalPhyQty} valueStyle={{ color: '#fff', fontSize: 20 }} /></Card></Col>
                                                    <Col span={4}><Card size="small" style={{ background: soSummary.accuracy >= 100 ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)', border: 'none', textAlign: 'center' }}><Statistic title={<span style={{ color: 'rgba(255,255,255,0.5)', fontSize: 11 }}>Accuracy</span>} value={soSummary.accuracy.toFixed(3)} suffix="%" valueStyle={{ color: soSummary.accuracy >= 100 ? '#10b981' : '#f87171', fontSize: 20 }} /></Card></Col>
                                                    <Col span={4}><Card size="small" style={{ background: 'rgba(16,185,129,0.1)', border: 'none', textAlign: 'center' }}><Statistic title={<span style={{ color: 'rgba(255,255,255,0.5)', fontSize: 11 }}>Matched</span>} value={soSummary.matched} valueStyle={{ color: '#10b981', fontSize: 20 }} /></Card></Col>
                                                    <Col span={4}><Card size="small" style={{ background: 'rgba(239,68,68,0.1)', border: 'none', textAlign: 'center' }}><Statistic title={<span style={{ color: 'rgba(255,255,255,0.5)', fontSize: 11 }}>Unmatched</span>} value={soSummary.unmatched} valueStyle={{ color: '#f87171', fontSize: 20 }} /></Card></Col>
                                                </Row>

                                                <Table
                                                    dataSource={soItems.map((item, i) => ({ ...item, key: i }))}
                                                    pagination={{ defaultPageSize: 20, showTotal: t => `${t} SKU` }}
                                                    size="small"
                                                    scroll={{ x: 800 }}
                                                    columns={[
                                                        { title: 'No', key: 'no', width: 50, render: (_: any, __: any, i: number) => i + 1 },
                                                        { title: 'No DO', dataIndex: 'do_number', key: 'do_number', width: 100 },
                                                        { title: 'SKU', dataIndex: 'sku', key: 'sku', width: 140 },
                                                        { title: 'Description', dataIndex: 'description', key: 'desc' },
                                                        { title: 'Location', dataIndex: 'location', key: 'loc', width: 120 },
                                                        { title: 'Sys Qty', dataIndex: 'sys_qty', key: 'sys', width: 80, align: 'center' as const },
                                                        { title: 'Phy Qty', dataIndex: 'phy_qty', key: 'phy', width: 80, align: 'center' as const },
                                                        { title: 'Variance', dataIndex: 'variance', key: 'var', width: 80, align: 'center' as const, render: (v: number) => <span style={{ color: v === 0 ? '#10b981' : '#f87171', fontWeight: 600 }}>{v}</span> },
                                                    ]}
                                                />
                                            </>
                                        )}
                                    </>
                                )}

                                {/* Disposal / Adjustment: manual SKU entry */}
                                {isManualEntry && (
                                    <>
                                        <Divider style={{ borderColor: 'rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.6)' }}>📦 Item SKU</Divider>
                                        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                                            <Input ref={skuRef} placeholder="Scan / Ketik SKU lalu Enter" value={skuInput} onChange={e => setSkuInput(e.target.value)} onPressEnter={handleAddSku} style={{ maxWidth: 400 }} prefix={<SearchOutlined style={{ color: 'rgba(255,255,255,0.3)' }} />} />
                                            <Button icon={<PlusOutlined />} onClick={handleAddSku}>Tambah</Button>
                                            <Button 
                                                icon={<DownloadOutlined />} 
                                                onClick={() => {
                                                    const template = "SKU,Deskripsi,Qty,Catatan\n111017,Cesar Beef & Veg 100gr Makanan Anjing Basah Premium,50,-\n112181,Cesar Tender Lamb dengan Coutry Veg 100gr Makanan Anjing Basah Super Premium,8,-";
                                                    const blob = new Blob([template], { type: 'text/csv' });
                                                    const url = window.URL.createObjectURL(blob);
                                                    const a = document.createElement('a');
                                                    a.href = url;
                                                    a.download = 'Template_Berita_Acara_Inventory.csv';
                                                    a.click();
                                                    window.URL.revokeObjectURL(url);
                                                }}
                                            >
                                                Template CSV
                                            </Button>
                                            <div style={{ position: 'relative', overflow: 'hidden', display: 'inline-block' }}>
                                                <Button icon={<FileTextOutlined />}>Import CSV</Button>
                                                <input 
                                                    type="file" 
                                                    accept=".csv" 
                                                    style={{ position: 'absolute', left: 0, top: 0, opacity: 0, width: '100%', height: '100%', cursor: 'pointer' }}
                                                    onChange={(e) => {
                                                        const file = e.target.files?.[0];
                                                        if (!file) return;
                                                        const reader = new FileReader();
                                                        reader.onload = (event) => {
                                                            const text = event.target?.result as string;
                                                            const lines = text.split('\n');
                                                            const newItems: SkuItem[] = [];
                                                            lines.forEach((line, i) => {
                                                                const separator = line.includes(';') ? ';' : ',';
                                                                const cols = line.split(separator).map(c => c.trim().replace(/^"|"$/g, ''));
                                                                if (cols.length >= 1 && cols[0] !== '') {
                                                                    if (i === 0 && isNaN(parseInt(cols[2] || '0')) && cols.length > 1) return; // skip header
                                                                    newItems.push({
                                                                        sku: cols[0],
                                                                        description: cols[1] || '',
                                                                        location: '',
                                                                        sys_qty: 0,
                                                                        phy_qty: parseInt(cols[2] || '0') || 0,
                                                                        variance: 0,
                                                                        note: cols[3] || ''
                                                                    });
                                                                }
                                                            });
                                                            if (newItems.length > 0) {
                                                                setItems((prev) => {
                                                                    const set = new Set(prev.map(p => p.sku.toLowerCase()));
                                                                    const filtered = newItems.filter(n => !set.has(n.sku.toLowerCase()));
                                                                    return [...prev, ...filtered];
                                                                });
                                                                message.success(`${newItems.length} SKU diproses`);
                                                            } else {
                                                                message.warning('Format CSV tidak sesuai. Format: SKU, Deskripsi, Qty, Catatan');
                                                            }
                                                        };
                                                        reader.readAsText(file);
                                                        e.target.value = '';
                                                    }}
                                                />
                                            </div>
                                        </div>
                                        {items.length > 0 && (
                                            <Table
                                                dataSource={items.map((item, i) => ({ ...item, key: i }))}
                                                pagination={false}
                                                size="small"
                                                style={{ marginBottom: 16 }}
                                                columns={[
                                                    { title: 'No', key: 'no', width: 50, render: (_: any, __: any, i: number) => i + 1 },
                                                    { title: 'No DO', dataIndex: 'do_number', key: 'do_number', width: 100, render: (v: string, _: any, i: number) => <Input value={v} size="small" placeholder="No DO" onChange={e => handleItemChange(i, 'do_number', e.target.value)} /> },
                                                    { title: 'SKU', dataIndex: 'sku', key: 'sku', width: 140 },
                                                    { title: 'Deskripsi', dataIndex: 'description', key: 'desc', render: (v: string, _: any, i: number) => <Input value={v} size="small" placeholder="Nama barang" onChange={e => handleItemChange(i, 'description', e.target.value)} /> },
                                                    { title: 'Qty', dataIndex: 'phy_qty', key: 'qty', width: 90, render: (v: number, _: any, i: number) => <Input type="number" min={0} value={v} size="small" style={{ width: 75 }} onChange={e => handleItemChange(i, 'phy_qty', parseInt(e.target.value) || 0)} /> },
                                                    { title: 'Catatan', dataIndex: 'note', key: 'note', render: (v: string, _: any, i: number) => <Input value={v} size="small" placeholder="Opsional" onChange={e => handleItemChange(i, 'note', e.target.value)} /> },
                                                    { title: '', key: 'del', width: 40, render: (_: any, __: any, i: number) => <Button type="text" size="small" icon={<DeleteOutlined />} danger onClick={() => handleRemoveSku(i)} /> },
                                                ]}
                                            />
                                        )}
                                        <Form.Item name="notes" label="Catatan Umum">
                                            <TextArea rows={2} placeholder="Catatan tambahan (opsional)" />
                                        </Form.Item>
                                    </>
                                )}

                                {/* Transfer Barang Damage: entry with batch, mfg, exp, damage reason */}
                                {isTransferDamage && (
                                    <>
                                        <Divider style={{ borderColor: 'rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.6)' }}>📦 Item Transfer Damage</Divider>
                                        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                                            <Input ref={skuRef} placeholder="Scan / Ketik SKU lalu Enter" value={skuInput} onChange={e => setSkuInput(e.target.value)} onPressEnter={handleAddSku} style={{ maxWidth: 400 }} prefix={<SearchOutlined style={{ color: 'rgba(255,255,255,0.3)' }} />} />
                                            <Button icon={<PlusOutlined />} onClick={handleAddSku}>Tambah</Button>
                                            <Button 
                                                icon={<DownloadOutlined />} 
                                                onClick={() => {
                                                    const template = "SKU,Deskripsi,Batch Number,Mfg Date,Exp Date,Damage Reason,Qty\n111017,Cesar Beef 100gr,BN001,2025-01-15,2026-01-15,External Damage,10\n112181,Cesar Lamb 100gr,BN002,2025-02-20,2026-02-20,Internal Damage,5";
                                                    const blob = new Blob([template], { type: 'text/csv' });
                                                    const url = window.URL.createObjectURL(blob);
                                                    const a = document.createElement('a');
                                                    a.href = url;
                                                    a.download = 'Template_Transfer_Damage.csv';
                                                    a.click();
                                                    window.URL.revokeObjectURL(url);
                                                }}
                                            >
                                                Template CSV
                                            </Button>
                                            <div style={{ position: 'relative', overflow: 'hidden', display: 'inline-block' }}>
                                                <Button icon={<FileTextOutlined />}>Import CSV</Button>
                                                <input 
                                                    type="file" 
                                                    accept=".csv" 
                                                    style={{ position: 'absolute', left: 0, top: 0, opacity: 0, width: '100%', height: '100%', cursor: 'pointer' }}
                                                    onChange={(e) => {
                                                        const file = e.target.files?.[0];
                                                        if (!file) return;
                                                        const reader = new FileReader();
                                                        reader.onload = (event) => {
                                                            const text = event.target?.result as string;
                                                            const lines = text.split('\n');
                                                            const newItems: TransferDamageItem[] = [];
                                                            lines.forEach((line, i) => {
                                                                const separator = line.includes(';') ? ';' : ',';
                                                                const cols = line.split(separator).map(c => c.trim().replace(/^"|"$/g, ''));
                                                                if (cols.length >= 1 && cols[0] !== '') {
                                                                    if (i === 0 && cols[0].toLowerCase().includes('sku')) return; // skip header
                                                                    newItems.push({
                                                                        sku: cols[0],
                                                                        description: cols[1] || '',
                                                                        batch_number: cols[2] || '',
                                                                        mfg_date: cols[3] || '',
                                                                        exp_date: cols[4] || '',
                                                                        damage_reason: cols[5] || '',
                                                                        qty: parseInt(cols[6]) || 0,
                                                                    });
                                                                }
                                                            });
                                                            if (newItems.length > 0) {
                                                                setTransferItems((prev) => {
                                                                    const set = new Set(prev.map(p => p.sku.toLowerCase()));
                                                                    const filtered = newItems.filter(n => !set.has(n.sku.toLowerCase()));
                                                                    return [...prev, ...filtered];
                                                                });
                                                                message.success(`${newItems.length} SKU diproses`);
                                                            } else {
                                                                message.warning('Format CSV tidak sesuai.');
                                                            }
                                                        };
                                                        reader.readAsText(file);
                                                        e.target.value = '';
                                                    }}
                                                />
                                            </div>
                                        </div>
                                        {transferItems.length > 0 && (
                                            <Table
                                                dataSource={transferItems.map((item, i) => ({ ...item, key: i }))}
                                                pagination={false}
                                                size="small"
                                                style={{ marginBottom: 16 }}
                                                scroll={{ x: 1000 }}
                                                columns={[
                                                    { title: 'No', key: 'no', width: 50, render: (_: any, __: any, i: number) => i + 1 },
                                                    { title: 'SKU', dataIndex: 'sku', key: 'sku', width: 130 },
                                                    { title: 'Deskripsi', dataIndex: 'description', key: 'desc', render: (v: string, _: any, i: number) => <Input value={v} size="small" placeholder="Nama barang" onChange={e => handleTransferItemChange(i, 'description', e.target.value)} /> },
                                                    { title: 'Qty', dataIndex: 'qty', key: 'qty', width: 80, render: (v: number, _: any, i: number) => <Input type="number" value={v} size="small" placeholder="Qty" onChange={e => handleTransferItemChange(i, 'qty', parseInt(e.target.value) || 0)} /> },
                                                    { title: 'Batch No.', dataIndex: 'batch_number', key: 'batch', width: 120, render: (v: string, _: any, i: number) => <Input value={v} size="small" placeholder="Batch" onChange={e => handleTransferItemChange(i, 'batch_number', e.target.value)} /> },
                                                    { title: 'Mfg. Date', dataIndex: 'mfg_date', key: 'mfg', width: 120, render: (v: string, _: any, i: number) => <Input value={v} size="small" placeholder="YYYY-MM-DD" onChange={e => handleTransferItemChange(i, 'mfg_date', e.target.value)} /> },
                                                    { title: 'Exp. Date', dataIndex: 'exp_date', key: 'exp', width: 120, render: (v: string, _: any, i: number) => <Input value={v} size="small" placeholder="YYYY-MM-DD" onChange={e => handleTransferItemChange(i, 'exp_date', e.target.value)} /> },
                                                    { title: 'Damage Reason', dataIndex: 'damage_reason', key: 'reason', width: 160, render: (v: string, _: any, i: number) => <Input value={v} size="small" placeholder="Alasan" onChange={e => handleTransferItemChange(i, 'damage_reason', e.target.value)} /> },
                                                    { title: '', key: 'del', width: 40, render: (_: any, __: any, i: number) => <Button type="text" size="small" icon={<DeleteOutlined />} danger onClick={() => handleRemoveTransferItem(i)} /> },
                                                ]}
                                            />
                                        )}

                                        {/* Security name + Photo uploads */}
                                        <Divider style={{ borderColor: 'rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.6)' }}>🔒 Pihak Security & Foto Dokumentasi</Divider>
                                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16, marginBottom: 16 }}>
                                            <Form.Item name="security_name" label="Nama Security" style={{ marginBottom: 0 }}>
                                                <Input placeholder="Nama petugas security yang cek" />
                                            </Form.Item>
                                            <div>
                                                <div style={{ marginBottom: 8, color: 'rgba(255,255,255,0.85)', fontSize: 14 }}>📸 Foto Fisik Barang</div>
                                                <div style={{ position: 'relative', overflow: 'hidden', display: 'inline-block' }}>
                                                    <Button icon={<CameraOutlined />} type={photoFisik ? 'primary' : 'default'}>{photoFisik ? '✓ Foto Terupload' : 'Upload Foto'}</Button>
                                                    <input
                                                        type="file"
                                                        accept="image/*"
                                                        style={{ position: 'absolute', left: 0, top: 0, opacity: 0, width: '100%', height: '100%', cursor: 'pointer' }}
                                                        onChange={(e) => {
                                                            const file = e.target.files?.[0];
                                                            if (!file) return;
                                                            if (file.size > 5 * 1024 * 1024) { message.error('Ukuran file max 5MB'); return; }
                                                            const reader = new FileReader();
                                                            reader.onload = (ev) => { setPhotoFisik(ev.target?.result as string); message.success('Foto fisik barang terupload'); };
                                                            reader.readAsDataURL(file);
                                                            e.target.value = '';
                                                        }}
                                                    />
                                                </div>
                                                {photoFisik && (
                                                    <div style={{ marginTop: 8 }}>
                                                        <img src={photoFisik} alt="Foto Fisik" style={{ maxWidth: 200, maxHeight: 150, borderRadius: 6, border: '1px solid rgba(255,255,255,0.15)' }} />
                                                        <Button type="text" size="small" danger onClick={() => setPhotoFisik('')} style={{ display: 'block', marginTop: 4 }}>Hapus Foto</Button>
                                                    </div>
                                                )}
                                            </div>
                                            <div>
                                                <div style={{ marginBottom: 8, color: 'rgba(255,255,255,0.85)', fontSize: 14 }}>📸 Foto History Transfer WMS</div>
                                                <div style={{ position: 'relative', overflow: 'hidden', display: 'inline-block' }}>
                                                    <Button icon={<CameraOutlined />} type={photoWms ? 'primary' : 'default'}>{photoWms ? '✓ Foto Terupload' : 'Upload Foto'}</Button>
                                                    <input
                                                        type="file"
                                                        accept="image/*"
                                                        style={{ position: 'absolute', left: 0, top: 0, opacity: 0, width: '100%', height: '100%', cursor: 'pointer' }}
                                                        onChange={(e) => {
                                                            const file = e.target.files?.[0];
                                                            if (!file) return;
                                                            if (file.size > 5 * 1024 * 1024) { message.error('Ukuran file max 5MB'); return; }
                                                            const reader = new FileReader();
                                                            reader.onload = (ev) => { setPhotoWms(ev.target?.result as string); message.success('Foto WMS history terupload'); };
                                                            reader.readAsDataURL(file);
                                                            e.target.value = '';
                                                        }}
                                                    />
                                                </div>
                                                {photoWms && (
                                                    <div style={{ marginTop: 8 }}>
                                                        <img src={photoWms} alt="Foto WMS" style={{ maxWidth: 200, maxHeight: 150, borderRadius: 6, border: '1px solid rgba(255,255,255,0.15)' }} />
                                                        <Button type="text" size="small" danger onClick={() => setPhotoWms('')} style={{ display: 'block', marginTop: 4 }}>Hapus Foto</Button>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </>
                                )}

                                {/* Disposal: entry with batch, mfg, exp, qty */}
                                {isDisposal && (
                                    <>
                                        <Divider style={{ borderColor: 'rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.6)' }}>🗑️ Item Disposal</Divider>
                                        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                                            <Input ref={skuRef} placeholder="Scan / Ketik SKU lalu Enter" value={skuInput} onChange={e => setSkuInput(e.target.value)} onPressEnter={() => { const sku = skuInput.trim(); if (!sku) return; if (disposalItems.find(i => i.sku.toLowerCase() === sku.toLowerCase())) { message.warning('SKU sudah ada'); } else { setDisposalItems([...disposalItems, { do_number: '', sku, description: '', batch_number: '', mfg_date: '', exp_date: '', qty: 0 }]); } setSkuInput(''); setTimeout(() => skuRef.current?.focus(), 50); }} style={{ maxWidth: 400 }} prefix={<SearchOutlined style={{ color: 'rgba(255,255,255,0.3)' }} />} />
                                            <Button icon={<PlusOutlined />} onClick={() => { const sku = skuInput.trim(); if (!sku) return; if (disposalItems.find(i => i.sku.toLowerCase() === sku.toLowerCase())) { message.warning('SKU sudah ada'); } else { setDisposalItems([...disposalItems, { do_number: '', sku, description: '', batch_number: '', mfg_date: '', exp_date: '', qty: 0 }]); } setSkuInput(''); setTimeout(() => skuRef.current?.focus(), 50); }}>Tambah</Button>
                                            <Button 
                                                icon={<DownloadOutlined />} 
                                                onClick={() => {
                                                    const template = "SKU,Deskripsi,Batch Number,Mfg Date,Exp Date,Qty\n111017,Cesar Beef 100gr,BN001,2025-01-15,2026-01-15,50\n112181,Cesar Lamb 100gr,BN002,2025-02-20,2026-02-20,25";
                                                    const blob = new Blob([template], { type: 'text/csv' });
                                                    const url = window.URL.createObjectURL(blob);
                                                    const a = document.createElement('a');
                                                    a.href = url;
                                                    a.download = 'Template_Disposal.csv';
                                                    a.click();
                                                    window.URL.revokeObjectURL(url);
                                                }}
                                            >
                                                Template CSV
                                            </Button>
                                            <div style={{ position: 'relative', overflow: 'hidden', display: 'inline-block' }}>
                                                <Button icon={<FileTextOutlined />}>Import CSV</Button>
                                                <input 
                                                    type="file" 
                                                    accept=".csv,.xlsx,.xls" 
                                                    style={{ position: 'absolute', left: 0, top: 0, opacity: 0, width: '100%', height: '100%', cursor: 'pointer' }}
                                                    onChange={(e) => {
                                                        const file = e.target.files?.[0];
                                                        if (!file) return;
                                                        const reader = new FileReader();
                                                        reader.onload = (event) => {
                                                            const text = event.target?.result as string;
                                                            const lines = text.split('\n');
                                                            const newItems: DisposalItem[] = [];
                                                            lines.forEach((line, i) => {
                                                                const separator = line.includes(';') ? ';' : ',';
                                                                const cols = line.split(separator).map(c => c.trim().replace(/^"|"$/g, ''));
                                                                if (cols.length >= 1 && cols[0] !== '') {
                                                                    if (i === 0 && cols[0].toLowerCase().includes('sku')) return;
                                                                    newItems.push({
                                                                        sku: cols[0],
                                                                        description: cols[1] || '',
                                                                        batch_number: cols[2] || '',
                                                                        mfg_date: cols[3] || '',
                                                                        exp_date: cols[4] || '',
                                                                        qty: parseInt(cols[5] || '0') || 0,
                                                                    });
                                                                }
                                                            });
                                                            if (newItems.length > 0) {
                                                                setDisposalItems((prev) => {
                                                                    const set = new Set(prev.map(p => p.sku.toLowerCase()));
                                                                    const filtered = newItems.filter(n => !set.has(n.sku.toLowerCase()));
                                                                    return [...prev, ...filtered];
                                                                });
                                                                message.success(`${newItems.length} SKU diproses`);
                                                            } else {
                                                                message.warning('Format CSV tidak sesuai.');
                                                            }
                                                        };
                                                        reader.readAsText(file);
                                                        e.target.value = '';
                                                    }}
                                                />
                                            </div>
                                        </div>
                                        {disposalItems.length > 0 && (
                                            <Table
                                                dataSource={disposalItems.map((item, i) => ({ ...item, key: i }))}
                                                pagination={false}
                                                size="small"
                                                style={{ marginBottom: 16 }}
                                                scroll={{ x: 900 }}
                                                columns={[
                                                    { title: 'No', key: 'no', width: 50, render: (_: any, __: any, i: number) => i + 1 },
                                                    { title: 'No DO', dataIndex: 'do_number', key: 'do_number', width: 100, render: (v: string, _: any, i: number) => <Input value={v} size="small" placeholder="No DO" onChange={e => handleDisposalItemChange(i, 'do_number', e.target.value)} /> },
                                                    { title: 'SKU', dataIndex: 'sku', key: 'sku', width: 130 },
                                                    { title: 'Deskripsi', dataIndex: 'description', key: 'desc', render: (v: string, _: any, i: number) => <Input value={v} size="small" placeholder="Nama barang" onChange={e => handleDisposalItemChange(i, 'description', e.target.value)} /> },
                                                    { title: 'Batch No.', dataIndex: 'batch_number', key: 'batch', width: 120, render: (v: string, _: any, i: number) => <Input value={v} size="small" placeholder="Batch" onChange={e => handleDisposalItemChange(i, 'batch_number', e.target.value)} /> },
                                                    { title: 'Mfg. Date', dataIndex: 'mfg_date', key: 'mfg', width: 120, render: (v: string, _: any, i: number) => <Input value={v} size="small" placeholder="YYYY-MM-DD" onChange={e => handleDisposalItemChange(i, 'mfg_date', e.target.value)} /> },
                                                    { title: 'Exp. Date', dataIndex: 'exp_date', key: 'exp', width: 120, render: (v: string, _: any, i: number) => <Input value={v} size="small" placeholder="YYYY-MM-DD" onChange={e => handleDisposalItemChange(i, 'exp_date', e.target.value)} /> },
                                                    { title: 'Qty', dataIndex: 'qty', key: 'qty', width: 90, render: (v: number, _: any, i: number) => <Input type="number" min={0} value={v} size="small" style={{ width: 75 }} onChange={e => handleDisposalItemChange(i, 'qty', parseInt(e.target.value) || 0)} /> },
                                                    { title: '', key: 'del', width: 40, render: (_: any, __: any, i: number) => <Button type="text" size="small" icon={<DeleteOutlined />} danger onClick={() => handleRemoveDisposalItem(i)} /> },
                                                ]}
                                            />
                                        )}

                                        {/* Photo uploads for Disposal */}
                                        <Divider style={{ borderColor: 'rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.6)' }}>📸 Foto Dokumentasi</Divider>
                                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
                                            <div>
                                                <div style={{ marginBottom: 8, color: 'rgba(255,255,255,0.85)', fontSize: 14 }}>📸 Foto Fisik Barang</div>
                                                <div style={{ position: 'relative', overflow: 'hidden', display: 'inline-block' }}>
                                                    <Button icon={<CameraOutlined />} type={disposalPhotoFisik.length ? 'primary' : 'default'}>
                                                        {disposalPhotoFisik.length ? `✓ ${disposalPhotoFisik.length} Foto Terupload` : 'Upload Foto'}
                                                    </Button>
                                                    <input
                                                        type="file"
                                                        accept="image/*"
                                                        multiple
                                                        style={{ position: 'absolute', left: 0, top: 0, opacity: 0, width: '100%', height: '100%', cursor: 'pointer' }}
                                                        onChange={e => {
                                                            void appendPhotoFiles(e.target.files, setDisposalPhotoFisik);
                                                            e.target.value = '';
                                                        }}
                                                    />
                                                </div>
                                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                                                    {disposalPhotoFisik.map((photo, index) => (
                                                        <div key={`${index}-${photo.slice(0, 32)}`}>
                                                            <img src={photo} alt={`Foto Fisik ${index + 1}`} style={{ maxWidth: 200, maxHeight: 150, borderRadius: 6, border: '1px solid rgba(255,255,255,0.15)' }} />
                                                            <Button type="text" size="small" danger onClick={() => setDisposalPhotoFisik(previous => previous.filter((_, i) => i !== index))} style={{ display: 'block', marginTop: 4 }}>
                                                                Hapus Foto {index + 1}
                                                            </Button>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                            <div>
                                                <div style={{ marginBottom: 8, color: 'rgba(255,255,255,0.85)', fontSize: 14 }}>📸 Foto Dokumentasi Disposal</div>
                                                <div style={{ position: 'relative', overflow: 'hidden', display: 'inline-block' }}>
                                                    <Button icon={<CameraOutlined />} type={disposalPhotoWms.length ? 'primary' : 'default'}>
                                                        {disposalPhotoWms.length ? `✓ ${disposalPhotoWms.length} Foto Terupload` : 'Upload Foto'}
                                                    </Button>
                                                    <input
                                                        type="file"
                                                        accept="image/*"
                                                        multiple
                                                        style={{ position: 'absolute', left: 0, top: 0, opacity: 0, width: '100%', height: '100%', cursor: 'pointer' }}
                                                        onChange={e => {
                                                            void appendPhotoFiles(e.target.files, setDisposalPhotoWms);
                                                            e.target.value = '';
                                                        }}
                                                    />
                                                </div>
                                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                                                    {disposalPhotoWms.map((photo, index) => (
                                                        <div key={`${index}-${photo.slice(0, 32)}`}>
                                                            <img src={photo} alt={`Foto Dokumentasi Disposal ${index + 1}`} style={{ maxWidth: 200, maxHeight: 150, borderRadius: 6, border: '1px solid rgba(255,255,255,0.15)' }} />
                                                            <Button type="text" size="small" danger onClick={() => setDisposalPhotoWms(previous => previous.filter((_, i) => i !== index))} style={{ display: 'block', marginTop: 4 }}>
                                                                Hapus Foto {index + 1}
                                                            </Button>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>
                                    </>
                                )}

                                <Button type="primary" icon={<PrinterOutlined />} size="large" onClick={handleSaveAndPrint}
                                    loading={soLoading}
                                    style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', border: 'none', fontWeight: 700 }}>
                                    💾 Simpan & Print
                                </Button>
                            </Form>
                        </Card>
                    ),
                },
                {
                    key: 'history', label: <span><ReloadOutlined /> Riwayat</span>,
                    children: (
                        <div>
                            <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                                <Popover trigger="click" placement="bottomRight" content={<div style={{ width: 280 }}><div style={{ marginBottom: 8, fontSize: 12, color: 'rgba(255,255,255,0.45)' }}>Masukkan keyword (satu per baris)</div><Input.TextArea value={search} onChange={e => setSearch(e.target.value)} placeholder={"Keyword 1\nKeyword 2\nKeyword 3"} autoSize={{ minRows: 4, maxRows: 10 }} style={{ marginBottom: 8 }} /><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><span style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)' }}>{searchTerms.length > 0 ? `${searchTerms.length} keyword aktif` : 'Tidak ada filter'}</span>{search && <Button size="small" danger onClick={() => setSearch('')}>Clear</Button>}</div></div>}><Badge count={searchTerms.length} size="small" offset={[-4, 4]}><Button icon={<SearchOutlined />}>{searchTerms.length > 0 ? `Search (${searchTerms.length})` : 'Search'}</Button></Badge></Popover>
                                <Button icon={<ReloadOutlined />} onClick={fetchData} loading={loading}>Refresh</Button>
                            </div>
                            <Table dataSource={filteredDocs} columns={columns} rowKey="id" loading={loading} size="small" scroll={{ x: 1000 }} pagination={{ defaultPageSize: 20, showTotal: t => `${t} dokumen` }} />
                        </div>
                    ),
                },
            ]} />

            {/* Print Preview Modal */}
            <Modal
                open={previewOpen} onCancel={() => setPreviewOpen(false)} width={850}
                footer={<Space><Button onClick={() => setPreviewOpen(false)}>Tutup</Button><Button type="primary" icon={<PrinterOutlined />} onClick={handlePrint}>Print</Button></Space>}
                title="Preview Berita Acara Inventory"
            >
                {previewDoc && (
                    <>
                        {/* Hidden header source for print (thead) */}
                        <div id="ba-print-header" style={{ display: 'none' }}>
                            <div className="doc-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 10, borderBottom: '2px solid #e0e0e0' }}>
                                <img src={LOGO_BASE64} alt="Logo" style={{ height: 48 }} />
                                <div style={{ textAlign: 'right' }}>
                                    <div style={{ fontSize: 14, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1, color: '#1a1a1a', marginBottom: 3 }}>
                                        Berita Acara — {previewDoc.doc_type}
                                    </div>
                                    {previewDoc.doc_type === 'Transfer Barang Damage' && (
                                        <div style={{ fontSize: 10, color: '#555', marginBottom: 2 }}>No Form: FRM-WH-JC/TRFDMG/001</div>
                                    )}
                                    <div style={{ fontSize: 11, color: '#555' }}>No: {previewDoc.doc_number}</div>
                                    {previewDoc.doc_type === 'Transfer Barang Damage' && (
                                        <div style={{ fontSize: 10, color: '#777', fontStyle: 'italic', marginTop: 2 }}>Berlaku sejak 15 Juni 2026</div>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Hidden footer source for print (tfoot) */}
                        <div id="ba-print-footer" style={{ display: 'none' }}>
                            <div className="print-footer-inner" style={{ borderTop: '1.5px solid #d0d0d0', paddingTop: 8, textAlign: 'left', fontSize: 8, color: '#888', lineHeight: 1.5 }}>
                                <div style={{ fontWeight: 700, fontSize: 9, color: '#555', marginBottom: 2, textTransform: 'uppercase', letterSpacing: 1.5 }}>PT. Global Jet Ecommerce</div>
                                <div>Landmark Pluit Tower B2, 7th Floor, Pluit, Penjaringan – Jakarta Utara</div>
                                <div>DKI Jakarta, 14450</div>
                                <div style={{ marginTop: 4, fontSize: 7, color: '#aaa' }}>Printed: {dayjs().format('DD/MM/YYYY HH:mm')}</div>
                            </div>
                        </div>

                        {/* Preview-only header (shown in modal only, NOT included in print innerHTML) */}
                        <div style={{ background: '#fff', color: '#1a1a1a', padding: '24px 24px 0', borderRadius: '8px 8px 0 0' }}>
                            <div className="doc-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, paddingBottom: 12, borderBottom: '2px solid #e0e0e0' }}>
                                <img src={LOGO_BASE64} alt="Logo" style={{ height: 52 }} />
                                <div style={{ textAlign: 'right' }}>
                                    <div style={{ fontSize: 15, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1, color: '#1a1a1a', marginBottom: 4 }}>
                                        Berita Acara — {previewDoc.doc_type}
                                    </div>
                                    {previewDoc.doc_type === 'Transfer Barang Damage' && (
                                        <div style={{ fontSize: 11, color: '#555', marginBottom: 2 }}>No Form: FRM-WH-JC/TRFDMG/001</div>
                                    )}
                                    <div style={{ fontSize: 12, color: '#555' }}>No: {previewDoc.doc_number}</div>
                                    {previewDoc.doc_type === 'Transfer Barang Damage' && (
                                        <div style={{ fontSize: 11, color: '#777', fontStyle: 'italic', marginTop: 2 }}>Berlaku sejak 15 Juni 2026</div>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Main content (print body - no header/footer, those come from thead/tfoot) */}
                        <div id="ba-inventory-print" style={{ background: '#fff', color: '#1a1a1a', padding: '0 24px 24px' }}>

                            {/* Meta */}
                            <div style={{ marginBottom: 20 }}>
                                <div style={{ marginBottom: 6 }}><strong style={{ display: 'inline-block', width: 80 }}>Tanggal</strong>: {previewDoc.date}</div>
                                <div style={{ marginBottom: 6 }}><strong style={{ display: 'inline-block', width: 80 }}>Dari</strong>: {previewDoc.dari}</div>
                                <div style={{ marginBottom: 6 }}><strong style={{ display: 'inline-block', width: 80 }}>PIC</strong>: {previewDoc.checker}</div>
                            </div>

                            {/* Stock Opname: Summary page */}
                            {previewDoc.doc_type === 'Stock Opname' && previewDoc.summary && (() => {
                                const s = previewDoc.summary as SOSummary;
                                return (
                                    <>
                                        <div style={{ marginBottom: 12 }}>
                                            {/* Introductory paragraph */}
                                            <div style={{ fontSize: 11, lineHeight: 1.8, marginBottom: 16, textAlign: 'justify' }}>
                                                <p style={{ marginBottom: 8 }}>Pada tanggal tersebut di atas, tim PT. Global Jet Ecommerce telah melaksanakan kegiatan <strong>Stock Opname</strong> terhadap seluruh SKU yang tercatat dalam sistem warehouse.</p>
                                                <p style={{ marginBottom: 8 }}>Kegiatan ini bertujuan untuk melakukan verifikasi dan validasi antara jumlah stok yang tercatat pada sistem (<em>system quantity</em>) dengan jumlah fisik aktual di lapangan (<em>physical quantity</em>), guna memastikan akurasi data inventori serta mengidentifikasi adanya selisih (<em>variance</em>) yang memerlukan tindak lanjut.</p>
                                                <p>Berikut adalah ringkasan hasil perhitungan stock opname:</p>
                                            </div>

                                            <div style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 12, borderBottom: '1px solid #ddd', paddingBottom: 6 }}>
                                                Summary Accuracy Stock Opname
                                            </div>
                                            <div className="summary-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
                                                <div className="summary-box" style={{ border: '1px solid #ccc', borderRadius: 6, padding: 10, textAlign: 'center' }}>
                                                    <div className="label" style={{ fontSize: 10, color: '#777', textTransform: 'uppercase' }}>Total SKU</div>
                                                    <div className="value" style={{ fontSize: 20, fontWeight: 700 }}>{s.totalSku}</div>
                                                </div>
                                                <div className="summary-box" style={{ border: '1px solid #ccc', borderRadius: 6, padding: 10, textAlign: 'center' }}>
                                                    <div className="label" style={{ fontSize: 10, color: '#777', textTransform: 'uppercase' }}>Total System Qty</div>
                                                    <div className="value" style={{ fontSize: 20, fontWeight: 700 }}>{s.totalSysQty.toLocaleString()}</div>
                                                </div>
                                                <div className="summary-box" style={{ border: '1px solid #ccc', borderRadius: 6, padding: 10, textAlign: 'center' }}>
                                                    <div className="label" style={{ fontSize: 10, color: '#777', textTransform: 'uppercase' }}>Total Physical Qty</div>
                                                    <div className="value" style={{ fontSize: 20, fontWeight: 700 }}>{s.totalPhyQty.toLocaleString()}</div>
                                                </div>
                                                <div className="summary-box" style={{ border: '1px solid #ccc', borderRadius: 6, padding: 10, textAlign: 'center' }}>
                                                    <div className="label" style={{ fontSize: 10, color: '#777', textTransform: 'uppercase' }}>Accuracy</div>
                                                    <div className="value" style={{ fontSize: 20, fontWeight: 700, color: s.accuracy >= 100 ? '#16a34a' : '#dc2626' }}>{s.accuracy.toFixed(3)}%</div>
                                                </div>
                                            </div>
                                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 4 }}>
                                                <div style={{ border: '1px solid #ccc', borderRadius: 6, padding: 10, textAlign: 'center' }}>
                                                    <div style={{ fontSize: 10, color: '#777', textTransform: 'uppercase' }}>Matched (Variance = 0)</div>
                                                    <div style={{ fontSize: 18, fontWeight: 700, color: '#16a34a' }}>{s.matched}</div>
                                                </div>
                                                <div style={{ border: '1px solid #ccc', borderRadius: 6, padding: 10, textAlign: 'center' }}>
                                                    <div style={{ fontSize: 10, color: '#777', textTransform: 'uppercase' }}>Unmatched (Variance ≠ 0)</div>
                                                    <div style={{ fontSize: 18, fontWeight: 700, color: '#dc2626' }}>{s.unmatched}</div>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Signatures on summary page */}
                                        <SignatureBlock pic={previewDoc.checker} kepadaName={previewDoc.kepadaName} kepadaPosisi={previewDoc.kepadaPosisi} />

                                        {/* Page 2: Lampiran */}
                                        <div className="page-break" style={{ pageBreakBefore: 'always', paddingTop: 16 }}>
                                            <div style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 12, borderBottom: '1px solid #ddd', paddingBottom: 6 }}>
                                                Lampiran — Stock Opname Detail | No: {previewDoc.doc_number} | {previewDoc.date}
                                            </div>

                                            <table style={{ width: '100%', borderCollapse: 'collapse', margin: '8px 0' }}>
                                                <thead>
                                                    <tr>
                                                        <th style={printTh}>No</th>
                                                        <th style={printTh}>No DO</th>
                                                        <th style={printTh}>SKU</th>
                                                        <th style={printTh}>Description</th>
                                                        <th style={printTh}>Sys. Qty</th>
                                                        <th style={printTh}>Phy. Qty</th>
                                                        <th style={printTh}>Variance</th>
                                                        <th style={printTh}>Remarks</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {(() => {
                                                        const grouped: Record<string, { do_number?: string; sku: string; description: string; sys_qty: number; phy_qty: number; variance: number }> = {};
                                                        (previewDoc.items || []).forEach((item: SkuItem) => {
                                                            const key = item.sku;
                                                            if (!grouped[key]) {
                                                                grouped[key] = { do_number: item.do_number || '', sku: item.sku, description: item.description || '', sys_qty: 0, phy_qty: 0, variance: 0 };
                                                            }
                                                            grouped[key].sys_qty += item.sys_qty || 0;
                                                            grouped[key].phy_qty += item.phy_qty || 0;
                                                        });
                                                        Object.values(grouped).forEach(g => { g.variance = g.phy_qty - g.sys_qty; });
                                                        return Object.values(grouped).map((g, i) => (
                                                            <tr key={i}>
                                                                <td style={printTd}>{i + 1}</td>
                                                                <td style={printTd}>{g.do_number || '-'}</td>
                                                                <td style={printTd}>{g.sku}</td>
                                                                <td style={printTd}>{g.description || '-'}</td>
                                                                <td style={{ ...printTd, textAlign: 'center' }}>{g.sys_qty}</td>
                                                                <td style={{ ...printTd, textAlign: 'center' }}>{g.phy_qty}</td>
                                                                <td style={{ ...printTd, textAlign: 'center', color: g.variance !== 0 ? '#dc2626' : '#16a34a', fontWeight: 600 }}>{g.variance}</td>
                                                                <td style={printTd}>{g.variance !== 0 ? 'Qty tidak sesuai' : 'OK'}</td>
                                                            </tr>
                                                        ));
                                                    })()}
                                                </tbody>
                                            </table>
                                        </div>
                                    </>
                                );
                            })()}

                            {/* Adjustment print */}
                            {previewDoc.doc_type !== 'Stock Opname' && previewDoc.doc_type !== 'Transfer Barang Damage' && previewDoc.doc_type !== 'Disposal' && (
                                <>
                                    <table style={{ width: '100%', borderCollapse: 'collapse', margin: '16px 0' }}>
                                        <thead>
                                            <tr>
                                                <th style={printTh}>No</th>
                                                <th style={printTh}>No DO</th>
                                                <th style={printTh}>SKU</th>
                                                <th style={printTh}>Deskripsi</th>
                                                <th style={printTh}>Qty</th>
                                                <th style={printTh}>Catatan</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(previewDoc.items || []).map((item: SkuItem, i: number) => (
                                                <tr key={i}>
                                                    <td style={printTd}>{i + 1}</td>
                                                    <td style={printTd}>{item.do_number || '-'}</td>
                                                    <td style={printTd}>{item.sku}</td>
                                                    <td style={printTd}>{item.description || '-'}</td>
                                                    <td style={printTd}>{item.phy_qty ?? 0}</td>
                                                    <td style={printTd}>{item.note || '-'}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>

                                    {typeof previewDoc.notes === 'string' && previewDoc.notes && (
                                        <div style={{ margin: '12px 0', padding: 8, border: '1px solid #ccc' }}>
                                            <strong>Catatan:</strong> {previewDoc.notes}
                                        </div>
                                    )}

                                    <SignatureBlock pic={previewDoc.checker} kepadaName={previewDoc.kepadaName} kepadaPosisi={previewDoc.kepadaPosisi} />
                                </>
                            )}

                            {/* Disposal print */}
                            {previewDoc.doc_type === 'Disposal' && (() => {
                                const docDate = dayjs(previewDoc.date);
                                const hariNames = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
                                const bulanNames = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
                                const hariStr = hariNames[docDate.day()];
                                const tglStr = docDate.date();
                                const bulanStr = bulanNames[docDate.month()];
                                const tahunStr = docDate.year();
                                const physicalPhotos = normalizePhotos(previewDoc.photoFisik);
                                const disposalPhotos = normalizePhotos(previewDoc.photoWms);
                                return (
                                    <>
                                        <div style={{ fontSize: 11, lineHeight: 1.8, marginBottom: 16, textAlign: 'justify' }}>
                                            <p style={{ marginBottom: 8 }}>
                                                Pada hari <strong>{hariStr}</strong>, {tglStr} {bulanStr} {tahunStr}, kami (Fulfillment Center Jetcommerce) telah melakukan proses <strong>disposal barang</strong> yang tidak layak jual/tidak dapat digunakan kembali.
                                            </p>
                                            <p style={{ marginBottom: 8 }}>
                                                Proses disposal dilakukan sesuai dengan prosedur yang berlaku, dengan persetujuan pihak terkait dan pengawasan dari tim Finance serta Vendor yang ditunjuk untuk pengangkutan barang disposal.
                                            </p>
                                            <p>Berikut adalah daftar barang yang di-disposal:</p>
                                        </div>

                                        <table style={{ width: '100%', borderCollapse: 'collapse', margin: '12px 0' }}>
                                            <thead>
                                                <tr>
                                                    <th style={printTh}>No</th>
                                                    <th style={printTh}>No DO</th>
                                                    <th style={printTh}>SKU</th>
                                                    <th style={printTh}>Deskripsi</th>
                                                    <th style={printTh}>Batch Number</th>
                                                    <th style={printTh}>Mfg. Date</th>
                                                    <th style={printTh}>Exp. Date</th>
                                                    <th style={printTh}>Qty</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {(previewDoc.items || []).map((item: any, i: number) => (
                                                    <tr key={i}>
                                                        <td style={printTd}>{i + 1}</td>
                                                        <td style={printTd}>{item.do_number || '-'}</td>
                                                        <td style={printTd}>{item.sku}</td>
                                                        <td style={printTd}>{item.description || '-'}</td>
                                                        <td style={printTd}>{item.batch_number || '-'}</td>
                                                        <td style={printTd}>{item.mfg_date || '-'}</td>
                                                        <td style={printTd}>{item.exp_date || '-'}</td>
                                                        <td style={{ ...printTd, textAlign: 'center' }}>{item.qty ?? 0}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>

                                        <DisposalSignatureBlock pic={previewDoc.checker} />

                                        {/* Photos */}
                                        {(physicalPhotos.length > 0 || disposalPhotos.length > 0) && (
                                            <div className="page-break" style={{ pageBreakBefore: 'always', paddingTop: 16 }}>
                                                <div style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 16, borderBottom: '1px solid #ddd', paddingBottom: 6 }}>
                                                    Lampiran Foto — {previewDoc.doc_number}
                                                </div>
                                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
                                                    {physicalPhotos.map((photo, index) => (
                                                        <div key={`physical-${index}`} style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}>
                                                            <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 8, color: '#333' }}>
                                                                Foto Fisik Barang {physicalPhotos.length > 1 ? index + 1 : ''}
                                                            </div>
                                                            <img src={photo} alt={`Foto Fisik Barang ${index + 1}`} style={{ width: '100%', maxHeight: 400, objectFit: 'contain', border: '1px solid #ccc', borderRadius: 4 }} />
                                                        </div>
                                                    ))}
                                                    {disposalPhotos.map((photo, index) => (
                                                        <div key={`disposal-${index}`} style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}>
                                                            <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 8, color: '#333' }}>
                                                                Foto Dokumentasi Disposal {disposalPhotos.length > 1 ? index + 1 : ''}
                                                            </div>
                                                            <img src={photo} alt={`Foto Dokumentasi Disposal ${index + 1}`} style={{ width: '100%', maxHeight: 400, objectFit: 'contain', border: '1px solid #ccc', borderRadius: 4 }} />
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </>
                                );
                            })()}

                            {/* Transfer Barang Damage print */}
                            {previewDoc.doc_type === 'Transfer Barang Damage' && (() => {
                                const docDate = dayjs(previewDoc.date);
                                const hariNames = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
                                const bulanNames = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
                                const hariStr = hariNames[docDate.day()];
                                const tglStr = docDate.date();
                                const bulanStr = bulanNames[docDate.month()];
                                const tahunStr = docDate.year();
                                return (
                                    <>
                                        {/* Introductory paragraph */}
                                        <div style={{ fontSize: 11, lineHeight: 1.8, marginBottom: 16, textAlign: 'justify' }}>
                                            <p style={{ marginBottom: 8 }}>
                                                Pada hari <strong>{hariStr}</strong>, {tglStr} {bulanStr} {tahunStr}, kami (Fulfillment Center Jetcommerce) project damage telah melakukan <strong>transfer barang damage</strong> dengan pengawasan security.
                                            </p>
                                            <p>Berikut adalah daftar barang yang ditransfer:</p>
                                        </div>

                                        <table style={{ width: '100%', borderCollapse: 'collapse', margin: '12px 0' }}>
                                            <thead>
                                                <tr>
                                                    <th style={printTh}>No</th>
                                                    <th style={printTh}>No DO</th>
                                                    <th style={printTh}>SKU</th>
                                                    <th style={printTh}>Deskripsi</th>
                                                    <th style={printTh}>Qty</th>
                                                    <th style={printTh}>Batch Number</th>
                                                    <th style={printTh}>Mfg. Date</th>
                                                    <th style={printTh}>Exp. Date</th>
                                                    <th style={printTh}>Damage Reason</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {(previewDoc.items || []).map((item: TransferDamageItem, i: number) => (
                                                    <tr key={i}>
                                                        <td style={printTd}>{i + 1}</td>
                                                        <td style={printTd}>{item.do_number || '-'}</td>
                                                        <td style={printTd}>{item.sku}</td>
                                                        <td style={printTd}>{item.description || '-'}</td>
                                                        <td style={printTd}>{item.qty || 0}</td>
                                                        <td style={printTd}>{item.batch_number || '-'}</td>
                                                        <td style={printTd}>{item.mfg_date || '-'}</td>
                                                        <td style={printTd}>{item.exp_date || '-'}</td>
                                                        <td style={printTd}>{item.damage_reason || '-'}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>

                                        <TransferDamageSignatureBlock pic={previewDoc.checker} securityName={previewDoc.securityName} />

                                        {/* Photos documentation page */}
                                        {(previewDoc.photoFisik || previewDoc.photoWms) && (
                                            <div className="page-break" style={{ pageBreakBefore: 'always', paddingTop: 16 }}>
                                                <div style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 16, borderBottom: '1px solid #ddd', paddingBottom: 6 }}>
                                                    Lampiran Foto — {previewDoc.doc_number}
                                                </div>
                                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
                                                    {previewDoc.photoFisik && (
                                                        <div>
                                                            <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 8, color: '#333' }}>1. Foto Fisik Barang</div>
                                                            <img src={previewDoc.photoFisik} alt="Foto Fisik Barang" style={{ width: '100%', maxHeight: 400, objectFit: 'contain', border: '1px solid #ccc', borderRadius: 4 }} />
                                                        </div>
                                                    )}
                                                    {previewDoc.photoWms && (
                                                        <div>
                                                            <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 8, color: '#333' }}>2. Foto History Transfer ke Damage dari WMS</div>
                                                            <img src={previewDoc.photoWms} alt="Foto WMS History" style={{ width: '100%', maxHeight: 400, objectFit: 'contain', border: '1px solid #ccc', borderRadius: 4 }} />
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                    </>
                                );
                            })()}
                        </div>

                        {/* Preview-only footer (visible in modal) */}
                        <div style={{ background: '#fff', color: '#1a1a1a', padding: '0 24px 16px', borderRadius: '0 0 8px 8px' }}>
                            <div style={{ paddingTop: 12, borderTop: '1.5px solid #d0d0d0', textAlign: 'left', fontSize: 9, color: '#888', lineHeight: 1.6 }}>
                                <div style={{ fontWeight: 700, fontSize: 10, color: '#555', marginBottom: 2, textTransform: 'uppercase', letterSpacing: 1.5 }}>PT. Global Jet Ecommerce</div>
                                <div>Landmark Pluit Tower B2, 7th Floor, Pluit, Penjaringan – Jakarta Utara</div>
                                <div>DKI Jakarta, 14450</div>
                                <div style={{ marginTop: 6, fontSize: 8, color: '#aaa' }}>Printed: {dayjs().format('DD/MM/YYYY HH:mm')}</div>
                            </div>
                        </div>
                    </>
                )}
            </Modal>
        </div>
    );
}

function SignatureBlock({ pic, kepadaName, kepadaPosisi }: { pic: string; kepadaName?: string; kepadaPosisi?: string }) {
    const sigStyle: React.CSSProperties = { width: '45%', textAlign: 'center', marginBottom: 24 };
    const labelStyle: React.CSSProperties = { fontSize: 11, marginBottom: 60 };
    const lineStyle: React.CSSProperties = { borderTop: '1px solid #333', paddingTop: 4, fontWeight: 600, fontSize: 11 };
    const roleStyle: React.CSSProperties = { fontSize: 10, color: '#555', marginTop: 2 };

    return (
        <div style={{ marginTop: 48 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                {/* Row 1 */}
                <div style={sigStyle}>
                    <div style={labelStyle}>Dibuat oleh,</div>
                    <div style={lineStyle}>({pic})</div>
                </div>
                <div style={sigStyle}>
                    <div style={labelStyle}>Diperiksa Oleh,</div>
                    <div style={lineStyle}>(Evan Budi Setiawan Pasaribu)</div>
                    <div style={roleStyle}>Warehouse, Supervisor</div>
                </div>
                {/* Row 2 */}
                <div style={sigStyle}>
                    <div style={labelStyle}>Mengetahui,</div>
                    <div style={lineStyle}>(Muhamad Irwan Prima)</div>
                    <div style={roleStyle}>Supply Chain, Manager</div>
                </div>
                <div style={sigStyle}>
                    <div style={labelStyle}>Mengetahui,</div>
                    <div style={lineStyle}>({kepadaName || '\u00a0'})</div>
                    {kepadaPosisi && <div style={roleStyle}>{kepadaPosisi}</div>}
                </div>
            </div>
        </div>
    );
}

function TransferDamageSignatureBlock({ pic, securityName }: { pic: string; securityName?: string }) {
    const sigStyle: React.CSSProperties = { width: '30%', textAlign: 'center', marginBottom: 24 };
    const labelStyle: React.CSSProperties = { fontSize: 11, marginBottom: 60 };
    const lineStyle: React.CSSProperties = { borderTop: '1px solid #333', paddingTop: 4, fontWeight: 600, fontSize: 11 };
    const roleStyle: React.CSSProperties = { fontSize: 10, color: '#555', marginTop: 2 };

    return (
        <div style={{ marginTop: 48 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <div style={sigStyle}>
                    <div style={labelStyle}>Dibuat,</div>
                    <div style={lineStyle}>({pic})</div>
                    <div style={roleStyle}>PIC Project Damage</div>
                </div>
                <div style={sigStyle}>
                    <div style={labelStyle}>Diketahui,</div>
                    <div style={lineStyle}>(Evan Budi Setiawan Pasaribu)</div>
                    <div style={roleStyle}>Warehouse, Supervisor</div>
                </div>
                <div style={sigStyle}>
                    <div style={labelStyle}>Dicek oleh Security,</div>
                    <div style={lineStyle}>
                        {securityName ? `(${securityName})` : '(.........................................)'}
                    </div>
                    <div style={roleStyle}>Security</div>
                </div>
            </div>
        </div>
    );
}

function DisposalSignatureBlock({ pic }: { pic: string }) {
    const sigStyle: React.CSSProperties = { width: '23%', textAlign: 'center', marginBottom: 24 };
    const labelStyle: React.CSSProperties = { fontSize: 11, marginBottom: 60 };
    const lineStyle: React.CSSProperties = { borderTop: '1px solid #333', paddingTop: 4, fontWeight: 600, fontSize: 11 };
    const roleStyle: React.CSSProperties = { fontSize: 10, color: '#555', marginTop: 2 };

    return (
        <div style={{ marginTop: 48 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <div style={sigStyle}>
                    <div style={labelStyle}>Dibuat,</div>
                    <div style={lineStyle}>({pic})</div>
                    <div style={roleStyle}>PIC</div>
                </div>
                <div style={sigStyle}>
                    <div style={labelStyle}>Diketahui,</div>
                    <div style={lineStyle}>(Evan Budi Setiawan Pasaribu)</div>
                    <div style={roleStyle}>Warehouse, Supervisor</div>
                </div>
                <div style={sigStyle}>
                    <div style={labelStyle}>Diketahui,</div>
                    <div style={lineStyle}>(Yohannes)</div>
                    <div style={roleStyle}>Tim Finance</div>
                </div>
                <div style={sigStyle}>
                    <div style={labelStyle}>Vendor,</div>
                    <div style={lineStyle}>(.........................................)</div>
                    <div style={roleStyle}>Vendor Disposal</div>
                </div>
            </div>
        </div>
    );
}

const printTh: React.CSSProperties = {
    border: '1px solid #333', padding: '5px 8px', textAlign: 'left',
    background: '#eee', fontWeight: 700, fontSize: 10, textTransform: 'uppercase',
};

const printTd: React.CSSProperties = {
    border: '1px solid #333', padding: '5px 8px', textAlign: 'left', fontSize: 11,
};
