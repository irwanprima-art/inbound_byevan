import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Alert, Button, Card, Col, Descriptions, Empty, Form, Input, InputNumber,
    Modal, Progress, Row, Segmented, Select, Space, Spin, Tag, Typography, message,
} from 'antd';
import {
    ClockCircleOutlined, EyeOutlined, PlayCircleOutlined, PlusOutlined,
    StopOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { isAxiosError } from 'axios';
import { vasJobsApi, type VasJob } from '../api/client';
import { usePageActive } from '../contexts/ActivePageContext';

const { Title, Text } = Typography;
const { TextArea } = Input;

const VAS_TYPES = ['Barcode', 'Hardbundle', 'Bundling', 'Repacking', 'Sticker', 'Polybag', 'Other'];
const ITEM_TYPES: VasJob['item_type'][] = ['Barang Jual', 'Gimmick'];
const STATUS_COLORS: Record<VasJob['status'], string> = {
    WAITING: 'orange',
    'IN PROGRESS': 'blue',
    COMPLETED: 'green',
};
const FILTER_OPTIONS = [
    { label: 'All', value: 'ALL' },
    { label: 'Waiting', value: 'WAITING' },
    { label: 'In Progress', value: 'IN PROGRESS' },
    { label: 'Completed', value: 'COMPLETED' },
];

type JobFilter = 'ALL' | VasJob['status'];
interface JobFormValues {
    vas_type: string;
    item_type: VasJob['item_type'];
    brand: string;
    sku_code: string;
    target_quantity: number;
    assigned_operator: string;
    remarks?: string;
}

function formatDuration(totalSeconds: number) {
    const seconds = Math.max(0, Math.floor(totalSeconds));
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainder = seconds % 60;
    return [hours, minutes, remainder].map(value => String(value).padStart(2, '0')).join(':');
}

function getElapsedSeconds(job: VasJob, now: number) {
    if (job.status === 'COMPLETED') return job.duration_seconds;
    if (job.status !== 'IN PROGRESS' || !job.started_at) return 0;
    const startedAt = new Date(job.started_at).getTime();
    return Number.isFinite(startedAt) ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0;
}

function formatTimestamp(value: string | null) {
    return value ? dayjs(value).format('DD/MM/YYYY HH:mm:ss') : '-';
}

function Detail({ label, value }: { label: string; value?: string | number | null }) {
    return (
        <div style={{ minWidth: 0 }}>
            <Text type="secondary" style={{ fontSize: 12 }}>{label}</Text>
            <div style={{ overflowWrap: 'anywhere', fontWeight: 500 }}>{value || '-'}</div>
        </div>
    );
}

export default function VasJobCardsPage() {
    const pageActive = usePageActive();
    const [jobs, setJobs] = useState<VasJob[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [workingJobId, setWorkingJobId] = useState<number | null>(null);
    const [filter, setFilter] = useState<JobFilter>('ALL');
    const [actualQuantities, setActualQuantities] = useState<Record<number, number>>({});
    const [now, setNow] = useState(Date.now());
    const [newJobOpen, setNewJobOpen] = useState(false);
    const [viewJob, setViewJob] = useState<VasJob | null>(null);
    const [form] = Form.useForm<JobFormValues>();

    const loadJobs = useCallback(async () => {
        setLoading(true);
        try {
            const response = await vasJobsApi.list();
            setNow(Date.now());
            setJobs(response.data);
            setActualQuantities(Object.fromEntries(
                response.data.map(job => [job.id, job.actual_quantity]),
            ));
        } catch (error) {
            const serverMessage = isAxiosError<{ error?: string }>(error)
                ? error.response?.data?.error
                : undefined;
            message.error(serverMessage || 'Gagal memuat VAS Job Card');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadJobs();
    }, [loadJobs]);

    useEffect(() => {
        if (!pageActive || !jobs.some(job => job.status === 'IN PROGRESS')) return;
        const timer = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, [jobs, pageActive]);

    const filteredJobs = useMemo(
        () => filter === 'ALL' ? jobs : jobs.filter(job => job.status === filter),
        [filter, jobs],
    );

    const summaries = [
        { label: 'Total Jobs', value: jobs.length, color: '#818cf8' },
        { label: 'Waiting', value: jobs.filter(job => job.status === 'WAITING').length, color: '#fbbf24' },
        { label: 'In Progress', value: jobs.filter(job => job.status === 'IN PROGRESS').length, color: '#60a5fa' },
        { label: 'Completed', value: jobs.filter(job => job.status === 'COMPLETED').length, color: '#34d399' },
    ];

    const updateJob = (updatedJob: VasJob) => {
        setJobs(previous => previous.map(job => job.id === updatedJob.id ? updatedJob : job));
        setActualQuantities(previous => ({
            ...previous,
            [updatedJob.id]: updatedJob.actual_quantity,
        }));
    };

    const handleCreate = async () => {
        let values: JobFormValues;
        try {
            values = await form.validateFields();
        } catch {
            return;
        }

        setSaving(true);
        try {
            const response = await vasJobsApi.create(values);
            setJobs(previous => [response.data, ...previous]);
            setActualQuantities(previous => ({ ...previous, [response.data.id]: 0 }));
            setNewJobOpen(false);
            form.resetFields();
            message.success('VAS Job Card berhasil dibuat');
        } catch (error) {
            const serverMessage = isAxiosError<{ error?: string }>(error)
                ? error.response?.data?.error
                : undefined;
            message.error(serverMessage || 'Gagal membuat VAS Job Card');
        } finally {
            setSaving(false);
        }
    };

    const handleStart = async (job: VasJob) => {
        setWorkingJobId(job.id);
        try {
            const response = await vasJobsApi.start(job.id);
            updateJob(response.data);
            message.success(`${response.data.job_id} dimulai`);
        } catch (error) {
            const serverMessage = isAxiosError<{ error?: string }>(error)
                ? error.response?.data?.error
                : undefined;
            message.error(serverMessage || 'Gagal memulai pekerjaan');
        } finally {
            setWorkingJobId(null);
        }
    };

    const handleEnd = async (job: VasJob) => {
        const actualQuantity = actualQuantities[job.id] ?? job.actual_quantity;
        if (!Number.isInteger(actualQuantity) || actualQuantity < 0) {
            message.error('Actual Quantity harus berupa angka bulat minimal 0');
            return;
        }

        setWorkingJobId(job.id);
        try {
            const response = await vasJobsApi.end(job.id, actualQuantity);
            updateJob(response.data);
            message.success(`${response.data.job_id} selesai`);
        } catch (error) {
            const serverMessage = isAxiosError<{ error?: string }>(error)
                ? error.response?.data?.error
                : undefined;
            message.error(serverMessage || 'Gagal mengakhiri pekerjaan');
        } finally {
            setWorkingJobId(null);
        }
    };

    const openNewJob = () => {
        form.resetFields();
        setNewJobOpen(true);
    };

    return (
        <div style={{ paddingBottom: 24 }}>
            <Row justify="space-between" align="middle" gutter={[16, 16]} style={{ marginBottom: 24 }}>
                <Col>
                    <Title level={2} style={{ margin: 0 }}>VAS Job Card</Title>
                    <Text type="secondary">Monitor and manage Value Added Service activities.</Text>
                </Col>
                <Col>
                    <Button type="primary" icon={<PlusOutlined />} onClick={openNewJob}>
                        New Job
                    </Button>
                </Col>
            </Row>

            <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
                {summaries.map(summary => (
                    <Col xs={12} md={6} key={summary.label}>
                        <Card size="small">
                            <Text type="secondary">{summary.label}</Text>
                            <div style={{ color: summary.color, fontSize: 28, fontWeight: 700 }}>
                                {summary.value}
                            </div>
                        </Card>
                    </Col>
                ))}
            </Row>

            <Row justify="space-between" align="middle" gutter={[12, 12]} style={{ marginBottom: 16 }}>
                <Col>
                    <Segmented
                        options={FILTER_OPTIONS}
                        value={filter}
                        onChange={value => setFilter(value as JobFilter)}
                    />
                </Col>
                <Col>
                    <Text type="secondary">{filteredJobs.length} job</Text>
                </Col>
            </Row>

            {loading ? (
                <div style={{ display: 'flex', justifyContent: 'center', padding: 64 }}>
                    <Spin size="large" />
                </div>
            ) : filteredJobs.length === 0 ? (
                <Card><Empty description={filter === 'ALL' ? 'Belum ada VAS Job' : 'Tidak ada job dengan status ini'} /></Card>
            ) : (
                <Row gutter={[16, 16]}>
                    {filteredJobs.map(job => {
                        const percent = job.target_quantity > 0
                            ? Math.min(100, Math.round((job.actual_quantity / job.target_quantity) * 100))
                            : 0;
                        const duration = formatDuration(getElapsedSeconds(job, now));
                        const statusColor = STATUS_COLORS[job.status];

                        return (
                            <Col xs={24} md={12} xl={8} key={job.id}>
                                <Card
                                    size="small"
                                    title={
                                        <Space wrap>
                                            <Text strong>{job.job_id}</Text>
                                            <Tag color="purple">{job.vas_type}</Tag>
                                        </Space>
                                    }
                                    extra={<Tag color={statusColor}>{job.status}</Tag>}
                                    style={{
                                        height: '100%',
                                        borderTop: `3px solid ${job.status === 'WAITING' ? '#fbbf24' : job.status === 'IN PROGRESS' ? '#60a5fa' : '#34d399'}`,
                                    }}
                                >
                                    <Row gutter={[12, 12]}>
                                        <Col span={12}><Detail label="Brand" value={job.brand} /></Col>
                                        <Col span={12}><Detail label="Item Type" value={job.item_type} /></Col>
                                        <Col span={12}><Detail label="SKU Code" value={job.sku_code} /></Col>
                                        {job.product_name && <Col span={24}><Detail label="Product Name" value={job.product_name} /></Col>}
                                        {job.original_barcode && <Col span={12}><Detail label="Original Barcode" value={job.original_barcode} /></Col>}
                                        {job.new_barcode && <Col span={12}><Detail label="New Barcode" value={job.new_barcode} /></Col>}
                                        <Col span={12}><Detail label="Operator" value={job.assigned_operator} /></Col>
                                        <Col span={12}><Detail label="Target Quantity" value={job.target_quantity} /></Col>
                                        {job.remarks && <Col span={24}><Detail label="Remarks" value={job.remarks} /></Col>}
                                    </Row>

                                    <div style={{ marginTop: 16 }}>
                                        <Row justify="space-between" align="middle">
                                            <Text type="secondary">Actual Quantity</Text>
                                            {job.status === 'IN PROGRESS' ? (
                                                <InputNumber
                                                    aria-label={`Actual Quantity ${job.job_id}`}
                                                    min={0}
                                                    precision={0}
                                                    value={actualQuantities[job.id] ?? job.actual_quantity}
                                                    onChange={value => setActualQuantities(previous => ({
                                                        ...previous,
                                                        [job.id]: value ?? 0,
                                                    }))}
                                                    disabled={workingJobId === job.id}
                                                    style={{ width: 120 }}
                                                />
                                            ) : (
                                                <Text strong>{job.actual_quantity}</Text>
                                            )}
                                        </Row>
                                        <Progress
                                            percent={percent}
                                            size="small"
                                            status={job.status === 'COMPLETED' ? 'success' : 'active'}
                                            showInfo={false}
                                        />
                                    </div>

                                    {job.status === 'IN PROGRESS' ? (
                                        <Alert
                                            type="info"
                                            showIcon
                                            icon={<ClockCircleOutlined />}
                                            message={`Duration ${duration}`}
                                            description={`Started ${formatTimestamp(job.started_at)}`}
                                            style={{ marginTop: 12 }}
                                        />
                                    ) : job.status === 'COMPLETED' ? (
                                        <div style={{ marginTop: 12 }}>
                                            <Text type="secondary">Completed {formatTimestamp(job.completed_at)}</Text>
                                            <div><Text strong>Duration {formatDuration(job.duration_seconds)}</Text></div>
                                        </div>
                                    ) : (
                                        <div style={{ marginTop: 12 }}>
                                            <Text type="secondary">Ready to start</Text>
                                        </div>
                                    )}

                                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
                                        {job.status === 'WAITING' && (
                                            <Button
                                                type="primary"
                                                icon={<PlayCircleOutlined />}
                                                loading={workingJobId === job.id}
                                                disabled={workingJobId !== null && workingJobId !== job.id}
                                                onClick={() => handleStart(job)}
                                            >
                                                START
                                            </Button>
                                        )}
                                        {job.status === 'IN PROGRESS' && (
                                            <Button
                                                danger
                                                icon={<StopOutlined />}
                                                loading={workingJobId === job.id}
                                                disabled={workingJobId !== null && workingJobId !== job.id}
                                                onClick={() => handleEnd(job)}
                                            >
                                                END
                                            </Button>
                                        )}
                                        {job.status === 'COMPLETED' && (
                                            <Button icon={<EyeOutlined />} onClick={() => setViewJob(job)}>
                                                VIEW
                                            </Button>
                                        )}
                                    </div>
                                </Card>
                            </Col>
                        );
                    })}
                </Row>
            )}

            <Modal
                title="New VAS Job"
                open={newJobOpen}
                onCancel={() => setNewJobOpen(false)}
                onOk={handleCreate}
                okText="Create Job"
                confirmLoading={saving}
                destroyOnHidden
            >
                <Form<JobFormValues>
                    form={form}
                    layout="vertical"
                    initialValues={{ vas_type: 'Barcode', item_type: 'Barang Jual', target_quantity: 1 }}
                >
                    <Form.Item name="vas_type" label="VAS Type" rules={[{ required: true }]}>
                        <Select options={VAS_TYPES.map(value => ({ value, label: value }))} />
                    </Form.Item>
                    <Form.Item name="item_type" label="Item Type" rules={[{ required: true }]}>
                        <Select options={ITEM_TYPES.map(value => ({ value, label: value }))} />
                    </Form.Item>
                    <Form.Item name="brand" label="Brand" rules={[{ required: true, whitespace: true }]}>
                        <Input />
                    </Form.Item>
                    <Form.Item name="sku_code" label="SKU Code" rules={[{ required: true, whitespace: true }]}>
                        <Input />
                    </Form.Item>
                    <Form.Item name="target_quantity" label="Target Quantity" rules={[{ required: true, type: 'number', min: 1 }]}>
                        <InputNumber min={1} precision={0} style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item name="assigned_operator" label="Assigned Operator" rules={[{ required: true, whitespace: true }]}>
                        <Input />
                    </Form.Item>
                    <Form.Item name="remarks" label="Remarks">
                        <TextArea rows={3} />
                    </Form.Item>
                </Form>
            </Modal>

            <Modal
                title={viewJob?.job_id || 'VAS Job Details'}
                open={viewJob !== null}
                onCancel={() => setViewJob(null)}
                footer={<Button onClick={() => setViewJob(null)}>Close</Button>}
            >
                {viewJob && (
                    <Descriptions column={1} bordered size="small">
                        <Descriptions.Item label="VAS Type">{viewJob.vas_type}</Descriptions.Item>
                        <Descriptions.Item label="Item Type">{viewJob.item_type || '-'}</Descriptions.Item>
                        <Descriptions.Item label="Brand">{viewJob.brand}</Descriptions.Item>
                        <Descriptions.Item label="SKU Code">{viewJob.sku_code}</Descriptions.Item>
                        <Descriptions.Item label="Product Name">{viewJob.product_name}</Descriptions.Item>
                        <Descriptions.Item label="Original Barcode">{viewJob.original_barcode}</Descriptions.Item>
                        <Descriptions.Item label="New Barcode">{viewJob.new_barcode || '-'}</Descriptions.Item>
                        <Descriptions.Item label="Target Quantity">{viewJob.target_quantity}</Descriptions.Item>
                        <Descriptions.Item label="Actual Quantity">{viewJob.actual_quantity}</Descriptions.Item>
                        <Descriptions.Item label="Assigned Operator">{viewJob.assigned_operator}</Descriptions.Item>
                        <Descriptions.Item label="Remarks">{viewJob.remarks || '-'}</Descriptions.Item>
                        <Descriptions.Item label="Started At">{formatTimestamp(viewJob.started_at)}</Descriptions.Item>
                        <Descriptions.Item label="Completed At">{formatTimestamp(viewJob.completed_at)}</Descriptions.Item>
                        <Descriptions.Item label="Total Duration">{formatDuration(viewJob.duration_seconds)}</Descriptions.Item>
                    </Descriptions>
                )}
            </Modal>
        </div>
    );
}
