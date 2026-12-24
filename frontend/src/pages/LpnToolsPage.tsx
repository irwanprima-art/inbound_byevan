import { useState } from 'react';
import { Alert, Button, Card, InputNumber, Select, Space, Table, Typography, message } from 'antd';
import { PrinterOutlined, TagsOutlined } from '@ant-design/icons';
import Barcode from 'react-barcode';
import { isAxiosError } from 'axios';
import { lpnLabelsApi, type LpnLabel } from '../api/client';

const { Title, Text } = Typography;

const LPN_TYPES = [
    { value: 'inspect', label: 'LPN Inspect (IN)' },
    { value: 'putaway', label: 'LPN Putaway (PTW)' },
    { value: 'transfer', label: 'LPN Transfer (TF)' },
] as const;

export default function LpnToolsPage() {
    const [type, setType] = useState<(typeof LPN_TYPES)[number]['value']>('inspect');
    const [quantity, setQuantity] = useState<number>(1);
    const [labels, setLabels] = useState<LpnLabel[]>([]);
    const [generating, setGenerating] = useState(false);
    const [printed, setPrinted] = useState(false);

    const generateLabels = async () => {
        if (!quantity || quantity < 1 || quantity > 200) {
            message.error('Jumlah label harus antara 1 sampai 200');
            return;
        }

        setGenerating(true);
        try {
            const response = await lpnLabelsApi.generate(type, quantity);
            setLabels(response.data.labels);
            setPrinted(false);
            message.success(`${response.data.labels.length} nomor LPN berhasil dibuat`);
        } catch (error) {
            const serverMessage = isAxiosError<{ error?: string }>(error)
                ? error.response?.data?.error
                : undefined;
            message.error(serverMessage || 'Gagal membuat nomor LPN');
        } finally {
            setGenerating(false);
        }
    };

    const printLabels = () => {
        if (labels.length === 0 || printed) return;
        setPrinted(true);
        window.print();
    };

    const columns = [
        {
            title: 'No.',
            key: 'index',
            width: 75,
            render: (_: unknown, __: LpnLabel, index: number) => index + 1,
        },
        {
            title: 'Kode LPN',
            dataIndex: 'lpn',
            key: 'lpn',
            render: (lpn: string) => <Text code copyable>{lpn}</Text>,
        },
    ];

    return (
        <div className="lpn-tools-page">
            <Title level={2}>Tools - Print LPN Label</Title>
            <Card className="lpn-tools-controls">
                <Space size="middle" wrap align="end">
                    <div>
                        <Text strong>Jenis LPN</Text>
                        <Select
                            aria-label="Jenis LPN"
                            value={type}
                            onChange={setType}
                            options={LPN_TYPES.map(option => ({ ...option }))}
                            style={{ display: 'block', width: 240, marginTop: 6 }}
                        />
                    </div>
                    <div>
                        <Text strong>Jumlah Label</Text>
                        <InputNumber
                            aria-label="Jumlah Label"
                            min={1}
                            max={200}
                            precision={0}
                            value={quantity}
                            onChange={value => setQuantity(value ?? 1)}
                            style={{ display: 'block', width: 160, marginTop: 6 }}
                        />
                    </div>
                    <Button
                        type="primary"
                        icon={<TagsOutlined />}
                        loading={generating}
                        onClick={generateLabels}
                    >
                        Generate LPN
                    </Button>
                    <Button
                        icon={<PrinterOutlined />}
                        disabled={labels.length === 0 || printed}
                        onClick={printLabels}
                    >
                        {printed ? 'Sudah dikirim ke printer' : 'Print Label'}
                    </Button>
                </Space>
                <Alert
                    showIcon
                    type="info"
                    className="lpn-tools-info"
                    title="Ukuran label 10 × 5 cm. Setiap LPN memakai barcode Code 128 dan nomor yang tersimpan tidak akan digunakan kembali."
                    description="Nomor yang sudah dibuat tetap tercatat meskipun proses cetak dibatalkan. Jika perlu mencetak ulang, generate batch baru agar mendapat LPN unik."
                />
            </Card>

            {labels.length > 0 && (
                <Card
                    className="lpn-tools-results"
                    title={`Batch saat ini — ${labels.length} label`}
                >
                    <Table<LpnLabel>
                        rowKey="id"
                        size="small"
                        pagination={{ pageSize: 20, showSizeChanger: false }}
                        dataSource={labels}
                        columns={columns}
                    />
                </Card>
            )}

            <div className="lpn-print-area" aria-hidden="true">
                {labels.map(label => (
                    <div className="lpn-print-label" key={label.id}>
                        <Barcode
                            value={label.lpn}
                            format="CODE128"
                            width={2}
                            height={75}
                            displayValue={false}
                            margin={0}
                            background="#ffffff"
                            lineColor="#000000"
                        />
                        <div className="lpn-print-code">{label.lpn}</div>
                    </div>
                ))}
            </div>
        </div>
    );
}
